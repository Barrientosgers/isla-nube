import { describe, expect, it } from 'vitest'
import {
  DAYS_PER_YEAR,
  HOURS_PER_DAY,
  VILLAGER_IDS,
  clockAt,
  createWorld,
  parseAction,
  setPlan,
  tickAtStartOfDay,
  type VillagerId,
  type WorldState,
  sendWhisper,
  pendingWhisper,
  command,
  setObedience,
  obeyedCommandment,
  OBEY_FAITH,
  COMMAND_DAYS,
} from '../engine/index.ts'
import { observe, type Brain } from './brain.ts'
import {
  PLAN_BONUS,
  PLAN_TARGET_BONUS,
  decideByRules,
  ruleBrain,
  decideWhispersByRule,
} from './rule-brain.ts'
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

describe('plans', () => {
  /** A week on RuleBrain where `id` makes the same plan every morning (or none). */
  function week(id: VillagerId, plan: Record<string, unknown> | null) {
    const w = createWorld(5)
    const thoughts: string[] = []
    for (let h = 0; h < 7 * HOURS_PER_DAY; h++) {
      if (plan && clockAt(w.tick).hour === 6) setPlan(w, id, plan)
      const { decisions } = runHourSync(w)
      const d = decisions[id]
      if (d) thoughts.push(d.thought)
    }
    return { world: w, t: tally(w)[id], thoughts }
  }

  it('give observe() the plan only on the day it was made', () => {
    const w = createWorld(1)
    expect(observe(w, 'mei').plan).toBeNull()
    setPlan(w, 'mei', { focus: 'stone', why: 'We need stone.' })
    expect(observe(w, 'mei').plan).toMatchObject({ focus: 'stone', day: 1 })
    expect(observe(w, 'bruno').plan).toBeNull()
    w.tick = tickAtStartOfDay(2) + 8
    expect(observe(w, 'mei').plan).toBeNull()
  })

  it('make no difference once the day is over: an old plan decides like no plan', () => {
    const planned = createWorld(3)
    const plain = createWorld(3)
    setPlan(planned, 'mei', { focus: 'stone' })
    planned.tick = plain.tick = tickAtStartOfDay(2) + 9
    expect(decideByRules(observe(planned, 'mei'))).toEqual(decideByRules(observe(plain, 'mei')))
  })

  it('nudge a free hour: a farmer with a stone plan mines far more than usual', () => {
    const usual = week('mei', null).t.mine ?? 0
    const planned = week('mei', { focus: 'stone', why: 'We need stone.' }).t.mine ?? 0
    expect(planned).toBeGreaterThan(usual + 5)
  })

  it('make the villager talk more with the person named in a social plan', () => {
    const talksWith = (w: WorldState, from: VillagerId, to: VillagerId) =>
      w.log.filter(
        (e) =>
          e.type === 'action' &&
          e.villager === from &&
          e.action.type === 'talk' &&
          e.action.with === to,
      ).length
    const usual = talksWith(week('mei', null).world, 'mei', 'tavi')
    const planned = talksWith(
      week('mei', { focus: 'socialize', target: 'tavi', why: 'Tavi seems lonely.' }).world,
      'mei',
      'tavi',
    )
    expect(planned).toBeGreaterThan(usual)
  })

  it('put the reason into the thought when a decision follows the plan', () => {
    const { thoughts } = week('mei', { focus: 'stone', why: 'We need stone.' })
    expect(thoughts.some((t) => t.endsWith('We need stone.'))).toBe(true)
    expect(thoughts.some((t) => !t.endsWith('We need stone.'))).toBe(true)
  })

  it('never beat survival: a starving villager with a plan still eats', () => {
    const w = createWorld(2)
    w.tick = tickAtStartOfDay(1) + 10
    w.villagers.bruno.needs.food = 8
    w.villagers.bruno.inventory.food = 3
    setPlan(w, 'bruno', { focus: 'explore', why: 'Adventure!' })
    expect(decideByRules(observe(w, 'bruno')).action.type).toBe('eat')
  })

  it('stay a nudge: the bonuses are smaller than the scores of urgent needs', () => {
    expect(PLAN_BONUS).toBeLessThan(0.5)
    expect(PLAN_BONUS + PLAN_TARGET_BONUS).toBeLessThan(0.9)
  })

  it('keep a whole year on RuleBrain with daily plans survivable', () => {
    const w = createWorld(42)
    for (let h = 0; h < YEAR; h++) {
      if (clockAt(w.tick).hour === 6) {
        setPlan(w, 'coco', { focus: 'perform', why: 'A song for everyone.' })
        setPlan(w, 'tavi', { focus: 'trade', target: 'mei' })
        setPlan(w, 'mei', { focus: 'rest' })
      }
      runHourSync(w)
    }
    const collapses = w.log.filter((e) => e.type === 'collapsed').length
    expect(collapses).toBeLessThanOrEqual(10)
    expect(w.structures.filter((x) => x.kind === 'house' && x.complete).length).toBeGreaterThan(0)
  })
})

describe('whispers on rules', () => {
  const decide = (id: VillagerId, text: string, liking = 0) => {
    const world = createWorld(1)
    world.relationships[id].bruno = liking
    sendWhisper(world, id, text)
    decideWhispersByRule(world)
    return world
  }

  it('lets Luma doubt and others believe', () => {
    expect(decide('luma', 'Bruno hides shells.').minds.luma.whispers[0]?.stance).toBe('doubted')
    const mei = decide('mei', 'Bruno hides shells.')
    expect(mei.minds.mei.whispers[0]?.stance).toBe('believed')
    expect(mei.relationships.mei.bruno).toBeLessThan(0)
  })

  it('will not believe an accusation against a friend', () => {
    const world = decide('mei', 'Bruno hides shells.', 40)
    expect(world.minds.mei.whispers[0]?.stance).toBe('doubted')
    expect(world.relationships.mei.bruno).toBe(40)
  })

  it('does not lower liking for kind news', () => {
    expect(decide('mei', 'Bruno saved you a berry.').relationships.mei.bruno).toBe(0)
  })

  it('has Coco pass it on, to be weighed the next hour', () => {
    const world = decide('coco', 'Bruno hides shells.')
    const told = VILLAGER_IDS.filter((id) => pendingWhisper(world, id))
    expect(told).toHaveLength(1)
    expect(told[0]).not.toBe('bruno')
    decideWhispersByRule(world)
    expect(pendingWhisper(world, told[0]!)).toBeNull()
  })

  it('skips whispers another mind is handling', () => {
    const world = createWorld(1)
    sendWhisper(world, 'mei', 'x')
    decideWhispersByRule(world, () => true)
    expect(pendingWhisper(world, 'mei')).not.toBeNull()
  })
})

describe('commandments', () => {
  const at = (obedience: 'devoted' | 'faithful' | 'free') => {
    const world = createWorld(1)
    setObedience(world, obedience)
    return world
  }
  const obeyers = (world: ReturnType<typeof createWorld>) =>
    VILLAGER_IDS.filter((id) => obeyedCommandment(world, id))

  it('is obeyed by everyone, the cautious or only believers, by the setting', () => {
    const devoted = at('devoted')
    command(devoted, 'rest')
    expect(obeyers(devoted)).toHaveLength(6)

    const faithful = at('faithful')
    command(faithful, 'rest')
    expect(obeyers(faithful)).toHaveLength(0)
    faithful.stockpile.food = 20
    expect(obeyers(faithful)).toHaveLength(6)

    const free = at('free')
    free.faith.levels.mei = OBEY_FAITH
    command(free, 'build')
    expect(obeyers(free)).toStrictEqual(['mei'])
    expect(free.log.at(-1)).toMatchObject({ type: 'commanded', obey: ['mei'], owner: true })
  })

  it('runs out', () => {
    const world = at('devoted')
    command(world, 'build')
    world.tick += COMMAND_DAYS * 24
    expect(obeyers(world)).toHaveLength(0)
  })

  it('changes what an obedient villager does, but not a starving one', () => {
    const world = at('devoted')
    world.villagers.mei.needs = { food: 90, warmth: 90, happiness: 60, energy: 80 }
    const before = decideByRules(observe(world, 'mei'))
    command(world, 'rest')
    const after = decideByRules(observe(world, 'mei'))
    expect(before.action.type).not.toBe('sleep')
    expect(after.action.type).toBe('sleep')
    expect(after.thought).toContain('The Creator asked.')

    world.villagers.mei.needs.food = 10
    expect(decideByRules(observe(world, 'mei')).action.type).not.toBe('sleep')
  })
})
