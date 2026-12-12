import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { VILLAGER_IDS, createWorld, type LogEntry } from '../engine/index.ts'
import { buildWeb, mutual, pairStory, tierOf } from './relationships.ts'

describe('tierOf', () => {
  it('names feelings from rivals to close friends', () => {
    expect([-80, -40, -20, -15, -14, 0, 14, 15, 39, 40, 90].map(tierOf)).toStrictEqual([
      'rivals',
      'rivals',
      'tense',
      'tense',
      'neutral',
      'neutral',
      'neutral',
      'friends',
      'friends',
      'close',
      'close',
    ])
  })
})

describe('buildWeb', () => {
  it('puts the six villagers on a circle, the first at the top', () => {
    const { nodes } = buildWeb(createWorld(1).relationships)
    expect(nodes.map((n) => n.id)).toStrictEqual([...VILLAGER_IDS])
    expect(nodes[0]).toStrictEqual({ id: 'bruno', x: 50, y: 12 })
    expect(new Set(nodes.map((n) => `${n.x},${n.y}`)).size).toBe(6)
    for (const n of nodes) expect(Math.hypot(n.x - 50, n.y - 50)).toBeCloseTo(38, 1)
  })

  it('has one edge per pair: 15 for six villagers', () => {
    const { edges } = buildWeb(createWorld(1).relationships)
    expect(edges).toHaveLength(15)
    expect(new Set(edges.map((e) => `${e.a}+${e.b}`)).size).toBe(15)
    expect(edges.every((e) => e.now === 0 && e.tier === 'neutral' && e.strength === 0)).toBe(true)
  })

  it('averages both directions but keeps each one', () => {
    const world = createWorld(1)
    world.relationships.bruno.mei = 60
    world.relationships.mei.bruno = 20
    const edge = buildWeb(world.relationships).edges.find((e) => e.a === 'bruno' && e.b === 'mei')
    expect(edge).toMatchObject({ now: 40, ab: 60, ba: 20, tier: 'close', strength: 0.4 })
  })

  it('shows a one-sided grudge as a negative edge', () => {
    const world = createWorld(1)
    world.relationships.tavi.luma = -90
    const edge = buildWeb(world.relationships).edges.find((e) => e.a === 'luma' && e.b === 'tavi')
    expect(edge).toMatchObject({ now: -45, ab: 0, ba: -90, tier: 'rivals' })
  })

  it('reflects real relationships after a run, all within range', () => {
    const world = createWorld(4)
    fastForward(world, 10 * 24)
    const { edges } = buildWeb(world.relationships)
    expect(edges.some((e) => e.now > 0)).toBe(true)
    expect(edges.every((e) => e.strength >= 0 && e.strength <= 1)).toBe(true)
    expect(mutual(world.relationships, 'bruno', 'mei')).toBe(
      mutual(world.relationships, 'mei', 'bruno'),
    )
  })
})

describe('pairStory', () => {
  const log: LogEntry[] = [
    { tick: 1, type: 'action', villager: 'bruno', action: { type: 'talk', with: 'mei' } },
    { tick: 2, type: 'action', villager: 'mei', action: { type: 'talk', with: 'bruno' } },
    { tick: 3, type: 'action', villager: 'mei', action: { type: 'talk', with: 'tavi' } },
    { tick: 4, type: 'trade', from: 'mei', to: 'bruno', give: { food: 1 }, get: { wood: 1 } },
    { tick: 5, type: 'trade', from: 'tavi', to: 'bruno', give: { food: 1 }, get: { wood: 1 } },
    { tick: 6, type: 'performance', by: 'coco', audience: ['mei'], festival: false },
    { tick: 7, type: 'performance', by: 'mei', audience: ['bruno', 'tavi'], festival: false },
  ]

  it('counts what the log says about one pair, in either direction', () => {
    expect(pairStory(log, 'bruno', 'mei')).toStrictEqual({
      trades: 1,
      recentChats: 2,
      recentShows: 1,
    })
    expect(pairStory(log, 'mei', 'bruno')).toStrictEqual(pairStory(log, 'bruno', 'mei'))
  })

  it('is all zeros for a pair that never met', () => {
    expect(pairStory(log, 'luma', 'gizmo')).toStrictEqual({
      trades: 0,
      recentChats: 0,
      recentShows: 0,
    })
  })
})
