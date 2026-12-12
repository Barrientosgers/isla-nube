import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { createWorld, tickAtStartOfDay, type LogEntry } from '../engine/index.ts'
import { TOP_MOMENTS, buildRecap, snapshotBefore } from './recap.ts'

const day = (d: number, hour = 12) => tickAtStartOfDay(d) + hour

describe('buildRecap', () => {
  it('picks the biggest moments and lists them in the order they happened', () => {
    const world = createWorld(1)
    const before = snapshotBefore(world)
    const entries: LogEntry[] = [
      { tick: day(1), type: 'structure-started', structure: 's1', kind: 'house', by: 'bruno' },
      { tick: day(1, 14), type: 'collapsed', villager: 'mei', cause: 'cold' },
      { tick: day(2), type: 'summit-reached', villager: 'luma' },
      { tick: day(2, 1), type: 'arrived', villager: 'tavi', place: 'river' },
      { tick: day(3), type: 'explosion', by: 'gizmo' },
      { tick: day(3, 2), type: 'event-started', event: 'storm', endsTick: day(4) },
      { tick: day(4), type: 'invention', by: 'gizmo', invention: 'clay-stove' },
      { tick: day(4, 2), type: 'performance', by: 'coco', audience: ['mei'], festival: false },
    ]
    const recap = buildRecap(before, world, entries)

    expect(recap.topMoments).toHaveLength(TOP_MOMENTS)
    expect(recap.topMoments.map((m) => m.text)).toStrictEqual([
      'Mei collapsed from the cold.',
      'Luma reached the glowing summit of Pico Nube!',
      "BOOM. One of Gizmo's machines exploded.",
      expect.stringContaining('Storm'),
      expect.stringContaining('Gizmo invented'),
    ])
    expect(recap.headlines.map((m) => [m.day, m.text])).toStrictEqual([
      [1, 'Mei collapsed from the cold.'],
      [2, 'Luma reached the glowing summit of Pico Nube!'],
      [3, "BOOM. One of Gizmo's machines exploded."],
      [4, expect.stringContaining('Gizmo invented')],
    ])
    expect(recap.counts).toStrictEqual({ housesBuilt: 0, festivals: 0, collapses: 1, trades: 0 })
  })

  it('reports new friendships and grudges by how much they changed', () => {
    const world = createWorld(1)
    const before = snapshotBefore(world)
    world.relationships.bruno.mei = 30
    world.relationships.mei.bruno = 20
    world.relationships.tavi.luma = -16
    world.relationships.coco.gizmo = 4 // too small to mention

    const recap = buildRecap(before, world, [])
    expect(recap.friendships).toStrictEqual([{ a: 'bruno', b: 'mei', now: 25, change: 25 }])
    expect(recap.grudges).toStrictEqual([{ a: 'luma', b: 'tavi', now: -8, change: -8 }])
  })

  it('shows each secret goal before and after', () => {
    const world = createWorld(4)
    const before = snapshotBefore(world)
    const firstNew = world.log.length
    fastForward(world, 14 * 24)
    const recap = buildRecap(before, world, world.log.slice(firstNew))

    expect(recap.goals.map((g) => g.id)).toStrictEqual([
      'bruno',
      'luma',
      'tavi',
      'mei',
      'coco',
      'gizmo',
    ])
    expect(recap.goals.every((g) => g.before === before.goals[g.id])).toBe(true)
    expect(recap.goals.some((g) => g.after > g.before)).toBe(true)
    expect(recap).toMatchObject({ hours: 14 * 24, fromDay: 1, toDay: 15 })
  })

  it('does not keep a link to the live relationships', () => {
    const world = createWorld(1)
    const before = snapshotBefore(world)
    world.relationships.bruno.mei = 50
    expect(before.relationships.bruno.mei).toBe(0)
  })
})
