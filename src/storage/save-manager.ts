/**
 * The save manager: decides WHEN to save and makes sure saves never overlap.
 *
 * It knows nothing about the browser. It gets a store (where to write), a
 * `capture` function (what to save) and a clock, so tests can run it in Node
 * with a MemoryStore and a fake clock.
 *
 * Two things are easy to get wrong with async saving, and are handled here:
 *  1. Overlap. Two saves in flight could finish out of order and leave the older
 *     one on disk. Saves are chained, so each starts after the previous ends.
 *  2. Torn snapshots. `createSave` copies the world synchronously, so the saved
 *     state is exactly the world at the moment `save()` was called, even if the
 *     simulation keeps running while the write happens.
 *
 * Page events (tab hidden, page closing) are wired up in the UI layer, which
 * simply calls `save()`.
 */

import { HOURS_PER_DAY, type WorldState } from '../engine/index.ts'
import { createSave, type SaveSettings } from './save-format.ts'
import { saveIsland, type KeyValueStore } from './store.ts'

export interface SaveSource {
  world: WorldState
  settings: SaveSettings
}

export class SaveManager {
  private chain: Promise<void> = Promise.resolve()
  private lastDay: number | null = null
  /** The most recent failure (for a friendly message), or null if the last save worked. */
  lastError: string | null = null

  private readonly store: KeyValueStore
  private readonly capture: () => SaveSource
  private readonly now: () => number

  constructor(store: KeyValueStore, capture: () => SaveSource, now: () => number = Date.now) {
    this.store = store
    this.capture = capture
    this.now = now
  }

  /**
   * Save the island as it is right now. Resolves when the write is done. Never
   * rejects: a failed save (full disk, private browsing) sets `lastError` and
   * the game goes on.
   */
  save(): Promise<void> {
    const { world, settings } = this.capture()
    const file = createSave(world, settings, this.now())
    this.chain = this.chain.then(async () => {
      try {
        await saveIsland(this.store, file)
        this.lastError = null
      } catch (error) {
        this.lastError = error instanceof Error ? error.message : String(error)
      }
    })
    return this.chain
  }

  /**
   * Call after the world advances. Saves once each time a new island day
   * starts. The first call only records the day (a freshly loaded island
   * is already saved).
   */
  onTick(tick: number): Promise<void> {
    const day = Math.floor(tick / HOURS_PER_DAY)
    const changed = this.lastDay !== null && day !== this.lastDay
    this.lastDay = day
    return changed ? this.save() : Promise.resolve()
  }
}
