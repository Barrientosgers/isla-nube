/**
 * Browser start-up: open the database, pick the island, load it.
 *
 * If IndexedDB is unavailable (some private modes, blocked storage) the game
 * still works: saves go to memory and are lost on close, and a notice says so.
 */

import { openIsland, chooseSeed, type OpenedIsland } from '../sim/session.ts'
import { randomSeed } from '../sim/controller.ts'
import { IndexedDbStore } from '../storage/indexeddb-store.ts'
import { MemoryStore, type KeyValueStore } from '../storage/store.ts'

export interface StartUp {
  store: KeyValueStore
  seed: number
  opened: OpenedIsland
}

/** `?seed=` from the address bar, or null. */
function seedFromUrl(): number | null {
  const value = Number(new URLSearchParams(window.location.search).get('seed'))
  return Number.isInteger(value) && value > 0 ? value : null
}

export async function startUp(): Promise<StartUp> {
  let store: KeyValueStore
  let storeNotice: string | null = null
  try {
    store = await IndexedDbStore.open()
  } catch {
    store = new MemoryStore()
    storeNotice = 'Saving is not available in this browser, so this island will not be kept.'
  }

  const seed = await chooseSeed(store, seedFromUrl(), randomSeed)
  const opened = await openIsland(store, seed, Date.now())
  return { store, seed, opened: { ...opened, notice: opened.notice ?? storeNotice } }
}
