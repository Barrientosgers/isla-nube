import { describe, expect, it } from 'vitest'
import { createWorld } from '../engine/index.ts'
import { createSave } from './save-format.ts'
import {
  MAX_ISLANDS,
  MemoryStore,
  backupKey,
  islandKey,
  lastPlayedSeed,
  loadIsland,
  recentSeeds,
  saveIsland,
} from './store.ts'

const saveOf = (seed: number, now = 1000) => createSave(createWorld(seed), { speed: 1 }, now)

describe('MemoryStore', () => {
  it('copies values in and out, like IndexedDB', async () => {
    const store = new MemoryStore()
    const value = { a: [1, 2] }
    await store.put('k', value)
    value.a.push(3)
    const read = (await store.get('k')) as typeof value
    read.a.push(4)
    expect(await store.get('k')).toStrictEqual({ a: [1, 2] })
    expect(await store.get('missing')).toBeUndefined()
  })
})

describe('saveIsland and loadIsland', () => {
  it('round-trips a save', async () => {
    const store = new MemoryStore()
    const save = saveOf(11)
    await saveIsland(store, save)
    expect(await loadIsland(store, 11)).toStrictEqual({ status: 'ok', save })
  })

  it('reports islands that were never saved', async () => {
    expect(await loadIsland(new MemoryStore(), 11)).toStrictEqual({ status: 'none' })
  })

  it('moves a damaged save to a backup instead of losing it', async () => {
    const store = new MemoryStore()
    await saveIsland(store, saveOf(11))
    const damaged = { ...saveOf(11), world: { broken: true } }
    await store.put(islandKey(11), damaged)

    const result = await loadIsland(store, 11)
    expect(result).toMatchObject({ status: 'corrupt' })
    expect(await store.get(backupKey(11))).toStrictEqual(damaged)
    expect(await store.get(islandKey(11))).toBeUndefined()
    expect(await loadIsland(store, 11)).toStrictEqual({ status: 'none' })
  })

  it('refuses a save filed under the wrong seed', async () => {
    const store = new MemoryStore()
    await store.put(islandKey(11), saveOf(12))
    expect(await loadIsland(store, 11)).toStrictEqual({
      status: 'corrupt',
      reason: 'seed does not match',
    })
  })
})

describe('recent islands', () => {
  it('opens the most recently played island', async () => {
    const store = new MemoryStore()
    expect(await lastPlayedSeed(store)).toBeNull()
    await saveIsland(store, saveOf(1))
    await saveIsland(store, saveOf(2))
    await saveIsland(store, saveOf(1))
    expect(await lastPlayedSeed(store)).toBe(1)
    expect(await recentSeeds(store)).toStrictEqual([1, 2])
  })

  it(`keeps only the ${MAX_ISLANDS} most recent islands`, async () => {
    const store = new MemoryStore()
    for (let seed = 1; seed <= MAX_ISLANDS + 2; seed++) await saveIsland(store, saveOf(seed))
    expect(await recentSeeds(store)).toStrictEqual([7, 6, 5, 4, 3])
    expect(await loadIsland(store, 1)).toStrictEqual({ status: 'none' })
    expect(await loadIsland(store, 2)).toStrictEqual({ status: 'none' })
  })

  it('rebuilds the list if it goes missing', async () => {
    const store = new MemoryStore()
    await saveIsland(store, saveOf(3))
    await saveIsland(store, saveOf(4))
    await store.put('recent', 'garbage')
    expect((await recentSeeds(store)).toSorted()).toStrictEqual([3, 4])
  })
})
