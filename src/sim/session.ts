/**
 * Opening an island: which seed, loading its save, catching up on the time away.
 *
 * Pure logic with an injected store and clock, so it is tested in Node. The
 * browser wiring (opening IndexedDB, reading the URL) lives in the UI layer.
 */

import { createWorld, type WorldState } from '../engine/index.ts'
import { loadIsland, lastPlayedSeed, type KeyValueStore } from '../storage/store.ts'
import { catchUp, type CatchUpResult } from './catch-up.ts'

/** A tab hidden for longer than this catches up when it comes back. */
export const HIDDEN_CATCH_UP_MS = 60_000

export interface OpenedIsland {
  world: WorldState
  speed: number
  /** What happened while away, or null (new island, or too little time passed). */
  away: CatchUpResult | null
  /** A friendly message when something went wrong and we recovered, else null. */
  notice: string | null
}

/**
 * Which island to open: the one in the URL, else the last one played, else a
 * new random one. `random` is injected because the engine never calls Math.random.
 */
export async function chooseSeed(
  store: KeyValueStore,
  fromUrl: number | null,
  random: () => number,
): Promise<number> {
  if (fromUrl !== null) return fromUrl
  try {
    return (await lastPlayedSeed(store)) ?? random()
  } catch {
    return random()
  }
}

/** Load island `seed` and catch up on the time since it was saved; or start it fresh. */
export async function openIsland(
  store: KeyValueStore,
  seed: number,
  now: number,
): Promise<OpenedIsland> {
  const fresh = (notice: string | null): OpenedIsland => ({
    world: createWorld(seed),
    speed: 1,
    away: null,
    notice,
  })

  let loaded
  try {
    loaded = await loadIsland(store, seed)
  } catch {
    return fresh('Your saved islands could not be read, so this island starts fresh.')
  }

  switch (loaded.status) {
    case 'none':
      return fresh(null)
    case 'corrupt':
      return fresh(
        `The saved island was damaged (${loaded.reason}). It was kept as a backup, and a fresh island started.`,
      )
    case 'ok': {
      const { world, settings, savedAt } = loaded.save
      const away = catchUp(world, now - savedAt)
      return { world, speed: settings.speed, away, notice: null }
    }
  }
}
