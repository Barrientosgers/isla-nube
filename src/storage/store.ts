/**
 * Where saves live, behind a tiny key-value interface.
 *
 * The app talks to `KeyValueStore`, not to IndexedDB directly. In the browser
 * that is IndexedDbStore; in tests it is MemoryStore. This is dependency
 * injection: the save logic below is tested fully in Node without a browser or
 * any extra packages.
 *
 * Keys:
 *   island:<seed>  the latest save of that island
 *   backup:<seed>  a save that failed to load, kept instead of being thrown away
 *   recent         seeds, most recently played first (at most MAX_ISLANDS)
 */

import { parseSave, type SaveFile } from './save-format.ts'

export interface KeyValueStore {
  get(key: string): Promise<unknown>
  put(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
  keys(): Promise<string[]>
}

/** Islands kept at once; saving a new one past this forgets the oldest. */
export const MAX_ISLANDS = 5

const RECENT_KEY = 'recent'
export const islandKey = (seed: number) => `island:${seed}`
export const backupKey = (seed: number) => `backup:${seed}`

/** In-memory store. Copies values in and out, like IndexedDB does. */
export class MemoryStore implements KeyValueStore {
  private readonly data = new Map<string, unknown>()

  async get(key: string): Promise<unknown> {
    return this.data.has(key) ? structuredClone(this.data.get(key)) : undefined
  }

  async put(key: string, value: unknown): Promise<void> {
    this.data.set(key, structuredClone(value))
  }

  async delete(key: string): Promise<void> {
    this.data.delete(key)
  }

  async keys(): Promise<string[]> {
    return [...this.data.keys()]
  }
}

/** Save an island and mark it as the most recently played. */
export async function saveIsland(store: KeyValueStore, save: SaveFile): Promise<void> {
  const seed = save.world.seed
  await store.put(islandKey(seed), save)

  const recent = [seed, ...(await recentSeeds(store)).filter((s) => s !== seed)]
  for (const old of recent.slice(MAX_ISLANDS)) {
    await store.delete(islandKey(old))
    await store.delete(backupKey(old))
  }
  await store.put(RECENT_KEY, recent.slice(0, MAX_ISLANDS))
}

export type LoadResult =
  | { status: 'ok'; save: SaveFile }
  | { status: 'none' }
  /** The save was damaged: it was moved to backup:<seed> and the island starts fresh. */
  | { status: 'corrupt'; reason: string }

export async function loadIsland(store: KeyValueStore, seed: number): Promise<LoadResult> {
  const raw = await store.get(islandKey(seed))
  if (raw === undefined) return { status: 'none' }

  const result = parseSave(raw)
  if (result.ok && result.save.world.seed === seed) return { status: 'ok', save: result.save }

  await store.put(backupKey(seed), raw)
  await store.delete(islandKey(seed))
  return { status: 'corrupt', reason: result.ok ? 'seed does not match' : result.reason }
}

/** The island to open when the page has no ?seed, or null on a first visit. */
export async function lastPlayedSeed(store: KeyValueStore): Promise<number | null> {
  return (await recentSeeds(store))[0] ?? null
}

/**
 * Seeds most recently played first. If the list is missing or damaged, it is
 * rebuilt from the saved islands (their order is then unknown).
 */
export async function recentSeeds(store: KeyValueStore): Promise<number[]> {
  const stored = await store.get(RECENT_KEY)
  const saved = new Set(
    (await store.keys())
      .filter((key) => key.startsWith('island:'))
      .map((key) => Number(key.slice('island:'.length))),
  )
  const recent = Array.isArray(stored) ? stored.filter((s): s is number => saved.has(s)) : []
  for (const seed of saved) if (!recent.includes(seed)) recent.push(seed)
  return recent
}
