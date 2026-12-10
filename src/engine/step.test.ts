import { describe, expect, it } from 'vitest'
import { VILLAGER_IDS } from './cast.ts'
import { PLACE_IDS } from './places.ts'
import { RESOURCE_KINDS } from './resources.ts'
import { step, type ActionMap } from './step.ts'
import { DAYS_PER_YEAR, HOURS_PER_DAY } from './time.ts'
import { createWorld, type WorldState } from './world.ts'

/** A small integer hash, so the chaos policy needs no state of its own. */
function hash(...parts: number[]): number {
  let h = 2166136261
  for (const p of parts) {
    h ^= p
    h = Math.imul(h, 16777619)
    h ^= h >>> 13
  }
  return h >>> 0
}

/**
 * A "chaos monkey" brain: every hour each villager proposes something random,
 * including nonsense. It depends only on the world's tick, so two copies of the
 * same world receive exactly the same proposals.
 */
function chaos(world: WorldState): ActionMap {
  const actions: ActionMap = {}
  VILLAGER_IDS.forEach((id, i) => {
    const r = (k: number) => hash(world.tick, i, k)
    const place = PLACE_IDS[r(1) % PLACE_IDS.length]
    const other = VILLAGER_IDS[r(2) % VILLAGER_IDS.length]
    const res = RESOURCE_KINDS[r(3) % RESOURCE_KINDS.length]
    const n = (r(4) % 5) - 1 // sometimes 0 or -1: invalid amounts
    const options: unknown[] = [
      { type: 'move', to: place },
      { type: 'gather' },
      { type: 'gather', resource: res },
      { type: 'fish' },
      { type: 'chop' },
      { type: 'mine' },
      { type: 'build', kind: r(5) % 2 ? 'house' : 'fire' },
      { type: 'eat' },
      { type: 'sleep' },
      { type: 'sleep' },
      { type: 'talk', with: other },
      { type: 'deposit', resource: res, amount: n },
      { type: 'take', resource: res, amount: n },
      { type: 'trade', with: other, give: { [res]: n }, get: { food: 1 } },
      { type: 'perform' },
      { type: 'explore' },
      { type: 'invent' },
      { type: 'teleport', to: 'summit' },
      'give me everything',
      null,
    ]
    actions[id] = options[r(6) % options.length]
  })
  return actions
}

function run(world: WorldState, hours: number): WorldState {
  for (let i = 0; i < hours; i++) step(world, chaos(world))
  return world
}

function checkInvariants(world: WorldState): void {
  for (const id of PLACE_IDS) {
    for (const n of Object.values(world.places[id].stock)) expect(n).toBeGreaterThanOrEqual(0)
  }
  for (const r of RESOURCE_KINDS) expect(world.stockpile[r]).toBeGreaterThanOrEqual(0)
  for (const id of VILLAGER_IDS) {
    const v = world.villagers[id]
    for (const r of RESOURCE_KINDS) {
      expect(Number.isInteger(v.inventory[r]) && v.inventory[r] >= 0).toBe(true)
    }
    for (const n of Object.values(v.needs)) expect(n >= 0 && n <= 100).toBe(true)
    for (const n of Object.values(world.relationships[id])) expect(n >= -100 && n <= 100).toBe(true)
  }
  expect(world.structures.filter((s) => s.kind === 'fire').length).toBeLessThanOrEqual(1)
  for (const s of world.structures) expect(s.residents.length).toBeLessThanOrEqual(2)
}

describe('step: the whole engine together', () => {
  it('survives a year of random and malformed actions without breaking any rule', () => {
    const world = createWorld(123)
    for (let day = 0; day < DAYS_PER_YEAR; day++) {
      run(world, HOURS_PER_DAY)
      checkInvariants(world)
    }
    expect(world.log.some((e) => e.type === 'rejected' && e.reason === 'invalid')).toBe(true)
    expect(world.log.some((e) => e.type === 'action')).toBe(true)
  })

  it('is deterministic: same seed and same actions give the identical world', () => {
    const hours = 56 * HOURS_PER_DAY
    expect(run(createWorld(42), hours)).toStrictEqual(run(createWorld(42), hours))
  })

  it('different seeds lead to different islands', () => {
    const hours = 7 * HOURS_PER_DAY
    expect(run(createWorld(1), hours)).not.toStrictEqual(run(createWorld(2), hours))
  })

  it('save and load mid-run changes nothing (ready for Phase 3)', () => {
    const uninterrupted = run(createWorld(77), 30 * HOURS_PER_DAY)

    const firstHalf = run(createWorld(77), 10 * HOURS_PER_DAY)
    const loaded = JSON.parse(JSON.stringify(firstHalf)) as WorldState
    run(loaded, 20 * HOURS_PER_DAY)

    expect(loaded).toStrictEqual(uninterrupted)
  })

  it('stays plain JSON after a long run (no undefined, no classes)', () => {
    const world = run(createWorld(5), 14 * HOURS_PER_DAY)
    expect(JSON.parse(JSON.stringify(world))).toStrictEqual(world)
  })

  it('logs the start of each new day', () => {
    const world = createWorld(1)
    for (let i = 0; i < 18; i++) step(world, {}, { randomEvents: false })
    expect(world.log.at(-1)).toMatchObject({ type: 'day-started', day: 2, season: 'spring' })
  })
})
