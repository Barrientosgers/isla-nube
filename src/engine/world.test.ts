import { describe, expect, it } from 'vitest'
import { VILLAGER_IDS } from './cast.ts'
import { PLACES, PLACE_IDS } from './places.ts'
import { clockAt } from './time.ts'
import { createWorld } from './world.ts'

describe('createWorld', () => {
  it('is deterministic: the same seed gives the same island', () => {
    expect(createWorld(42)).toStrictEqual(createWorld(42))
  })

  it('gives different seeds different islands', () => {
    expect(createWorld(42)).not.toStrictEqual(createWorld(43))
  })

  it('survives a JSON round trip unchanged (ready for saves and replays)', () => {
    const world = createWorld(42)
    expect(JSON.parse(JSON.stringify(world))).toStrictEqual(world)
  })

  it('starts at dawn on day 1 of spring', () => {
    expect(clockAt(createWorld(1).tick)).toMatchObject({ day: 1, hour: 6, season: 'spring' })
  })

  it('wakes all six villagers in the Village with empty pockets', () => {
    const world = createWorld(1)
    expect(Object.keys(world.villagers)).toEqual([...VILLAGER_IDS])
    for (const id of VILLAGER_IDS) {
      const v = world.villagers[id]
      expect(v.location).toBe('village')
      expect(v.travel).toBeNull()
      expect(Object.values(v.inventory).every((n) => n === 0)).toBe(true)
      for (const value of Object.values(v.needs)) expect(value >= 0 && value <= 100).toBe(true)
    }
  })

  it('starts everyone as strangers, with no feelings about themselves', () => {
    const world = createWorld(1)
    for (const id of VILLAGER_IDS) {
      expect(world.relationships[id][id]).toBeUndefined()
      expect(Object.values(world.relationships[id])).toEqual([0, 0, 0, 0, 0])
    }
  })

  it('fills each place with its starting resources', () => {
    const world = createWorld(1)
    for (const id of PLACE_IDS) {
      for (const source of PLACES[id].sources) {
        expect(world.places[id].stock[source.resource]).toBe(source.initial)
      }
    }
  })

  it('records its creation in the log and normalizes the seed', () => {
    const world = createWorld(-1)
    expect(world.seed).toBe(4294967295)
    expect(world.log).toEqual([{ tick: 6, type: 'world-created', seed: 4294967295 }])
  })

  it('rejects non-integer seeds', () => {
    expect(() => createWorld(1.5)).toThrow(RangeError)
  })
})
