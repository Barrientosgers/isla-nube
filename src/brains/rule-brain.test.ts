import { describe, expect, it } from 'vitest'
import {
  DAYS_PER_YEAR,
  HOURS_PER_DAY,
  VILLAGER_IDS,
  createWorld,
  parseAction,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'
import { observe, type Brain } from './brain.ts'
import { decideByRules, ruleBrain } from './rule-brain.ts'
import { allRuleBrains, fastForward, runHour, runHourSync } from './runner.ts'

const YEAR = DAYS_PER_YEAR * HOURS_PER_DAY

/** How often each villager did each kind of thing, read from the log. */
function tally(world: WorldState): Record<VillagerId, Record<string, number>> {
  const out = {} as Record<VillagerId, Record<string, number>>
  for (const id of VILLAGER_IDS) out[id] = {}
  const bump = (id: VillagerId, key: string) => (out[id][key] = (out[id][key] ?? 0) + 1)
  for (const e of world.log) {
    if (e.type === 'action') bump(e.villager, e.action.type)
    if (e.type === 'performance') bump(e.by, 'perform')
    if (e.type === 'trade') bump(e.from, 'trade')
    if (e.type === 'action' && e.action.type === 'gather' && e.gained?.shells) {
      bump(e.villager, 'shells')
    }
  }
  return out
}

/** The villager who did `key` most often. */
function champion(t: ReturnType<typeof tally>, key: string): VillagerId {
  return VILLAGER_IDS.reduce((a, b) => ((t[b][key] ?? 0) > (t[a][key] ?? 0) ? b : a))
}

describe('RuleBrain', () => {
  const world = createWorld(42)
  fastForward(world, YEAR)
  const t = tally(world)

  it('only ever proposes well-formed actions', () => {
    const w = createWorld(7)
    for (let h = 0; h < 7 * HOURS_PER_DAY; h++) {
      for (const id of VILLAGER_IDS) {
        expect(parseAction(decideByRules(observe(w, id)).action)).not.toBeNull()
      }
      runHourSync(w)
    }
  })

  it('is deterministic: the same moment gives the same decision', () => {
    const w = createWorld(3)
    expect(decideByRules(observe(w, 'mei'))).toEqual(decideByRules(observe(w, 'mei')))
  })

  it('explains every decision with a thought', () => {
    const d = decideByRules(observe(createWorld(1), 'bruno'))
    expect(d.thought.length).toBeGreaterThan(0)
  })

  it('eats when hungry and food is at hand', () => {
    const w = createWorld(1)
    w.villagers.tavi.needs.food = 20
    w.villagers.tavi.inventory.food = 2
    expect(decideByRules(observe(w, 'tavi')).action).toEqual({ type: 'eat' })
  })

  it('sleeps at night in the Village', () => {
    const w = createWorld(1)
    w.tick = 23
    w.villagers.mei.needs.energy = 50
    expect(decideByRules(observe(w, 'mei')).action).toEqual({ type: 'sleep' })
  })

  it.each([
    ['bruno', 'build'],
    ['luma', 'explore'],
    ['tavi', 'shells'],
    ['coco', 'perform'],
    ['gizmo', 'invent'],
  ] as const)('personality shows: %s does the most "%s"', (id, key) => {
    expect(champion(t, key)).toBe(id)
  })

  it('personality shows: Mei gathers the most food', () => {
    const food = (id: VillagerId) => (t[id].gather ?? 0) + (t[id].fish ?? 0)
    expect(VILLAGER_IDS.reduce((a, b) => (food(b) > food(a) ? b : a))).toBe('mei')
  })

  it('a village on RuleBrain survives its first year: houses before winter, few collapses', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const w = createWorld(seed)
      fastForward(w, 21 * HOURS_PER_DAY) // up to the first day of winter
      expect(w.structures.some((s) => s.kind === 'house' && s.complete)).toBe(true)
      fastForward(w, 7 * HOURS_PER_DAY)
      expect(w.log.filter((e) => e.type === 'collapsed').length).toBeLessThanOrEqual(2)
    }
  })
})

describe('runner', () => {
  it('works the same with an async brain as with a sync one', async () => {
    const slow: Brain = { kind: 'ollama', decide: async (obs) => ruleBrain.decide(obs) }
    const brains = {} as Record<VillagerId, Brain>
    for (const id of VILLAGER_IDS) brains[id] = slow

    const a = createWorld(11)
    const b = createWorld(11)
    for (let h = 0; h < 2 * HOURS_PER_DAY; h++) {
      await runHour(a, brains)
      runHourSync(b, allRuleBrains())
    }
    expect(a).toStrictEqual(b)
  })

  it('returns each decision with its thought', () => {
    const { decisions } = runHourSync(createWorld(1))
    expect(Object.keys(decisions)).toHaveLength(6)
    for (const d of Object.values(decisions)) expect(d?.thought).toBeTruthy()
  })

  it('fast-forward is deterministic and save/load safe', () => {
    const straight = createWorld(5)
    fastForward(straight, 10 * HOURS_PER_DAY)
    const half = createWorld(5)
    fastForward(half, 4 * HOURS_PER_DAY)
    const loaded = JSON.parse(JSON.stringify(half)) as WorldState
    fastForward(loaded, 6 * HOURS_PER_DAY)
    expect(loaded).toStrictEqual(straight)
  })
})
