import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import {
  VILLAGER_IDS,
  addReflection,
  createWorld,
  recordSaid,
  resolveWhisper,
  sendWhisper,
  setPlan,
  tickAtStartOfDay,
  type LogEntry,
} from '../engine/index.ts'
import { RECENT_LINES, dayLines, inspect, whisperReports } from './inspector.ts'

describe('inspect', () => {
  it('describes a fresh villager: cast facts, needs, goal, place and feelings', () => {
    const view = inspect(createWorld(1), 'bruno', 'Time to build.')
    expect(view).toMatchObject({
      id: 'bruno',
      name: 'Bruno',
      species: 'badger',
      role: 'builder',
      where: 'At the Village',
      hasHome: false,
      thought: 'Time to build.',
      recent: [],
    })
    expect(view.goal.description).toBe('Build the first real house.')
    expect(view.goal.progress).toBe(0)
    expect(view.feelings).toHaveLength(5)
    expect(view.feelings.map((f) => f.id)).not.toContain('bruno')
    expect(Object.values(view.needs).every(Number.isInteger)).toBe(true)
  })

  it('says where a walking or collapsed villager is', () => {
    const world = createWorld(1)
    world.villagers.mei.travel = { to: 'river', hoursLeft: 2 }
    world.villagers.tavi.collapsedHours = 3
    expect(inspect(world, 'mei', null).where).toBe('Walking to Crystal River')
    expect(inspect(world, 'tavi', null).where).toBe('Collapsed at the Village')
  })

  it('sorts feelings warmest first and names their tier', () => {
    const world = createWorld(1)
    world.relationships.bruno.mei = 50
    world.relationships.bruno.tavi = -20
    const { feelings } = inspect(world, 'bruno', null)
    expect(feelings[0]).toStrictEqual({ id: 'mei', score: 50, tier: 'close' })
    expect(feelings.at(-1)).toStrictEqual({ id: 'tavi', score: -20, tier: 'tense' })
  })

  it('lists what happened to this villager, newest first, and nothing about others', () => {
    const world = createWorld(1)
    world.log = [
      { tick: 1, type: 'action', villager: 'mei', action: { type: 'chop' } },
      { tick: 2, type: 'action', villager: 'bruno', action: { type: 'chop' } },
      { tick: 3, type: 'trade', from: 'tavi', to: 'bruno', give: { food: 1 }, get: { wood: 2 } },
      { tick: 4, type: 'performance', by: 'coco', audience: ['bruno'], festival: false },
      { tick: 5, type: 'collapsed', villager: 'mei', cause: 'cold' },
    ]
    expect(inspect(world, 'bruno', null).recent.map((r) => r.text)).toStrictEqual([
      'Listens to Coco perform',
      'Gets 1 food from Tavi for 2 wood',
      'Chops wood',
    ])
  })

  it('folds identical lines in a row into one with a count', () => {
    const world = createWorld(1)
    const sleep = (tick: number): LogEntry => ({
      tick,
      type: 'action',
      villager: 'mei',
      action: { type: 'sleep' },
    })
    world.log = [
      { tick: 1, type: 'action', villager: 'mei', action: { type: 'eat' } },
      sleep(2),
      sleep(3),
      sleep(4),
    ]
    expect(inspect(world, 'mei', null).recent).toStrictEqual([
      { tick: 4, text: 'Sleeps', count: 3 },
      { tick: 1, text: 'Eats', count: 1 },
    ])
  })

  it('ignores idle hours and rejected actions', () => {
    const world = createWorld(1)
    world.log = [
      { tick: 1, type: 'action', villager: 'mei', action: { type: 'idle' } },
      { tick: 2, type: 'rejected', villager: 'mei', action: { type: 'chop' }, reason: 'storm' },
    ]
    expect(inspect(world, 'mei', null).recent).toStrictEqual([])
  })

  it('works for everyone on a real run, with a capped recent list', () => {
    const world = createWorld(4)
    fastForward(world, 10 * 24)
    for (const id of VILLAGER_IDS) {
      const view = inspect(world, id, null)
      expect(view.recent.length).toBeGreaterThan(0)
      expect(view.recent.length).toBeLessThanOrEqual(RECENT_LINES)
      expect(view.goal.progress).toBeGreaterThanOrEqual(0)
      expect(view.goal.progress).toBeLessThanOrEqual(100)
    }
  })

  it('does not hand out live state that the simulation could change', () => {
    const world = createWorld(1)
    const view = inspect(world, 'bruno', null)
    world.villagers.bruno.inventory.wood = 99
    expect(view.inventory.wood).toBe(0)
  })
})

describe('inspect: plan, diary and words (AI villagers)', () => {
  it('has no plan and an empty diary for a villager who thinks with rules', () => {
    const view = inspect(createWorld(1), 'bruno', null)
    expect(view.plan).toBeNull()
    expect(view.diary).toStrictEqual([])
  })

  it("shows today's plan as a sentence, and nothing once the day is over", () => {
    const world = createWorld(1)
    setPlan(world, 'mei', { focus: 'socialize', target: 'tavi', why: 'He looked lonely.' })
    expect(inspect(world, 'mei', null).plan).toBe(
      'Plans to spend time with others (especially Tavi). He looked lonely.',
    )
    world.tick = tickAtStartOfDay(3) + 8
    expect(inspect(world, 'mei', null).plan).toBeNull()
  })

  it('lists the diary newest first', () => {
    const world = createWorld(1)
    addReflection(world, 'coco', 'First night.')
    world.tick += 24
    addReflection(world, 'coco', 'Second night.')
    expect(inspect(world, 'coco', null).diary.map((d) => d.text)).toStrictEqual([
      'Second night.',
      'First night.',
    ])
  })

  it('shows what they said and what was said to them in Recently', () => {
    const world = createWorld(1)
    recordSaid(world, 'mei', 'tavi', 'Good morning!')
    expect(inspect(world, 'mei', null).recent[0]?.text).toBe(
      'Says to Tavi: \u201cGood morning!\u201d',
    )
    expect(inspect(world, 'tavi', null).recent[0]?.text).toBe('Mei says: \u201cGood morning!\u201d')
    expect(inspect(world, 'bruno', null).recent).toStrictEqual([])
  })
})

describe('dayLines', () => {
  it('summarises only today, folds repeats and ignores other villagers', () => {
    const world = createWorld(1)
    world.tick = tickAtStartOfDay(2) + 10
    const sleep = (tick: number, villager: 'mei' | 'tavi'): LogEntry => ({
      tick,
      type: 'action',
      villager,
      action: { type: 'sleep' },
    })
    world.log.push(
      sleep(5, 'mei'),
      sleep(tickAtStartOfDay(2) + 8, 'mei'),
      sleep(tickAtStartOfDay(2) + 9, 'mei'),
    )
    world.log.push(sleep(tickAtStartOfDay(2) + 9, 'tavi'))
    expect(dayLines(world, 'mei')).toStrictEqual(['Sleeps (x2)'])
    expect(dayLines(world, 'bruno')).toStrictEqual([])
  })
})

describe('whisperReports', () => {
  it('pairs each whisper with its decision, oldest decided first, including pass-ons', () => {
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'First.')
    sendWhisper(world, 'tavi', 'Second.')
    resolveWhisper(world, 'tavi', { believe: true, tell: 'mei' })
    expect(
      whisperReports(world.log).map((r) => [r.text, r.to, r.from, r.believed, r.told]),
    ).toStrictEqual([
      ['First.', 'mei', 'tavi', null, null],
      ['Second.', 'tavi', null, null, null],
      ['First.', 'tavi', null, true, 'mei'],
    ])
  })
})

describe('inspect: faith', () => {
  it('is shown only once the Creator has acted', () => {
    const world = createWorld(1)
    expect(inspect(world, 'mei', null).faith).toBeNull()
    world.faith.lastActTick = world.tick
    expect(inspect(world, 'mei', null).faith).toBe(30)
  })
})
