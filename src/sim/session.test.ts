import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { createWorld } from '../engine/index.ts'
import { createSave } from '../storage/save-format.ts'
import { MemoryStore, backupKey, islandKey, saveIsland } from '../storage/store.ts'
import { AWAY_MS_PER_HOUR } from './catch-up.ts'
import { chooseSeed, openIsland } from './session.ts'

const HOUR_MS = 60 * 60 * 1000

async function storeWithIsland(seed: number, savedAt: number, speed = 5) {
  const store = new MemoryStore()
  const world = createWorld(seed)
  fastForward(world, 10)
  await saveIsland(store, createSave(world, { speed }, savedAt))
  return { store, savedTick: world.tick }
}

describe('chooseSeed', () => {
  it('prefers the seed in the URL', async () => {
    const { store } = await storeWithIsland(3, 0)
    expect(await chooseSeed(store, 8, () => 99)).toBe(8)
  })

  it('falls back to the last island played', async () => {
    const { store } = await storeWithIsland(3, 0)
    expect(await chooseSeed(store, null, () => 99)).toBe(3)
  })

  it('picks a random seed on a first visit', async () => {
    expect(await chooseSeed(new MemoryStore(), null, () => 99)).toBe(99)
  })
})

describe('openIsland', () => {
  it('starts a fresh island when nothing was saved', async () => {
    const opened = await openIsland(new MemoryStore(), 5, 1000)
    expect(opened.world).toStrictEqual(createWorld(5))
    expect(opened).toMatchObject({ speed: 1, away: null, notice: null })
  })

  it('catches up on the time away and keeps the saved speed', async () => {
    const { store, savedTick } = await storeWithIsland(3, 0)
    const opened = await openIsland(store, 3, HOUR_MS)
    expect(opened.speed).toBe(5)
    expect(opened.away?.hours).toBe(24)
    expect(opened.world.tick).toBe(savedTick + 24)
    expect(opened.away?.recap.hours).toBe(24)
  })

  it('reaches the same world as an island that ran the whole time', async () => {
    const { store } = await storeWithIsland(3, 0)
    const opened = await openIsland(store, 3, 5 * AWAY_MS_PER_HOUR)
    const straight = createWorld(3)
    fastForward(straight, 15)
    expect(opened.world).toStrictEqual(straight)
  })

  it('resumes without a recap when too little time passed', async () => {
    const { store, savedTick } = await storeWithIsland(3, 0)
    const opened = await openIsland(store, 3, AWAY_MS_PER_HOUR - 1)
    expect(opened.away).toBeNull()
    expect(opened.world.tick).toBe(savedTick)
  })

  it('moves a damaged save to a backup and starts fresh with a notice', async () => {
    const store = new MemoryStore()
    await store.put(islandKey(4), { format: 'isla-nube-save', version: 1 })
    const opened = await openIsland(store, 4, 1000)
    expect(opened.world).toStrictEqual(createWorld(4))
    expect(opened.notice).toMatch(/damaged/)
    expect(await store.get(backupKey(4))).toBeDefined()
  })

  it('starts fresh with a notice when the store cannot be read', async () => {
    const broken = new MemoryStore()
    broken.get = () => Promise.reject(new Error('blocked'))
    const opened = await openIsland(broken, 4, 1000)
    expect(opened.world).toStrictEqual(createWorld(4))
    expect(opened.notice).toMatch(/could not be read/)
  })
})
