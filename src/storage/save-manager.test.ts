import { describe, expect, it } from 'vitest'
import { createWorld, HOURS_PER_DAY } from '../engine/index.ts'
import { SaveManager } from './save-manager.ts'
import { loadIsland, MemoryStore, type KeyValueStore } from './store.ts'

function setup(store: KeyValueStore = new MemoryStore()) {
  const world = createWorld(7)
  let clock = 1000
  const manager = new SaveManager(
    store,
    () => ({ world, settings: { speed: 2 } }),
    () => clock,
  )
  return { store, world, manager, setClock: (t: number) => (clock = t) }
}

describe('SaveManager.save', () => {
  it('writes the island with settings and the time of the save', async () => {
    const { store, manager } = setup()
    await manager.save()
    const loaded = await loadIsland(store, 7)
    expect(loaded.status).toBe('ok')
    if (loaded.status === 'ok') {
      expect(loaded.save.savedAt).toBe(1000)
      expect(loaded.save.settings.speed).toBe(2)
    }
  })

  it('saves the world as it was when save() was called, not when the write ended', async () => {
    const { store, world, manager } = setup()
    const startTick = world.tick
    const done = manager.save()
    world.tick = 99 // the simulation keeps running during the write
    await done
    const loaded = await loadIsland(store, 7)
    expect(loaded.status === 'ok' && loaded.save.world.tick).toBe(startTick)
  })

  it('runs overlapping saves one after the other, so the newest wins', async () => {
    const memory = new MemoryStore()
    const order: number[] = []
    const slow: KeyValueStore = {
      get: (k) => memory.get(k),
      delete: (k) => memory.delete(k),
      keys: () => memory.keys(),
      async put(key, value) {
        if (key.startsWith('island:')) {
          const savedAt = (value as { savedAt: number }).savedAt
          // The first save is slower than the second; without chaining it would finish last.
          await new Promise((r) => setTimeout(r, savedAt === 1000 ? 20 : 1))
          order.push(savedAt)
        }
        return memory.put(key, value)
      },
    }
    const { manager, setClock } = setup(slow)
    const first = manager.save()
    setClock(2000)
    const second = manager.save()
    await Promise.all([first, second])
    expect(order).toStrictEqual([1000, 2000])
    const loaded = await loadIsland(memory, 7)
    expect(loaded.status === 'ok' && loaded.save.savedAt).toBe(2000)
  })

  it('does not reject when the store fails, and recovers on the next save', async () => {
    let failing = true
    const memory = new MemoryStore()
    const flaky: KeyValueStore = {
      get: (k) => memory.get(k),
      delete: (k) => memory.delete(k),
      keys: () => memory.keys(),
      async put(key, value) {
        if (failing) throw new Error('disk full')
        return memory.put(key, value)
      },
    }
    const { manager } = setup(flaky)
    await expect(manager.save()).resolves.toBeUndefined()
    expect(manager.lastError).toBe('disk full')
    failing = false
    await manager.save()
    expect(manager.lastError).toBeNull()
  })
})

describe('SaveManager.onTick', () => {
  it('only records the day on the first call', async () => {
    const { store, manager } = setup()
    await manager.onTick(5)
    expect(await store.keys()).toStrictEqual([])
  })

  it('saves once when a new island day starts, not on every hour', async () => {
    const { store, manager } = setup()
    await manager.onTick(HOURS_PER_DAY - 2)
    await manager.onTick(HOURS_PER_DAY - 1)
    expect(await store.keys()).toStrictEqual([])
    await manager.onTick(HOURS_PER_DAY)
    expect(await store.keys()).toContain('island:7')
  })
})
