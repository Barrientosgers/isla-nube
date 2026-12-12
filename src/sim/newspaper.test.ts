import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { createWorld, tickAtStartOfDay, type LogEntry } from '../engine/index.ts'
import { STORIES_PER_EDITION, buildEditions } from './newspaper.ts'

const at = (day: number, hour = 12) => tickAtStartOfDay(day) + hour

const log: LogEntry[] = [
  { tick: at(1), type: 'structure-started', structure: 's1', kind: 'house', by: 'bruno' },
  { tick: at(1, 14), type: 'collapsed', villager: 'mei', cause: 'cold' },
  {
    tick: at(1, 15),
    type: 'trade',
    from: 'tavi',
    to: 'mei',
    give: { food: 1 },
    get: { shells: 1 },
  },
  { tick: at(3), type: 'summit-reached', villager: 'luma' },
  { tick: at(3, 2), type: 'explosion', by: 'gizmo' },
  { tick: at(3, 3), type: 'collapsed', villager: 'bruno', cause: 'hunger' },
  { tick: at(3, 4), type: 'structure-started', structure: 's2', kind: 'fire', by: 'bruno' },
  { tick: at(3, 5), type: 'fire-out' },
  { tick: at(2, 22), type: 'event-started', event: 'storm', endsTick: at(4, 2) },
]

describe('buildEditions', () => {
  const editions = buildEditions(log, at(4, 8))

  it('prints one edition per day so far, newest first, and only today is not final', () => {
    expect(editions.map((e) => e.day)).toStrictEqual([4, 3, 2, 1])
    expect(editions.map((e) => e.final)).toStrictEqual([false, true, true, true])
  })

  it('leads with the biggest story and lists the next ones in order', () => {
    const day3 = editions.find((e) => e.day === 3)!
    expect(day3.headline?.text).toBe('Luma reached the glowing summit of Pico Nube!')
    expect(day3.stories).toHaveLength(STORIES_PER_EDITION)
    expect(day3.stories.map((s) => s.tick)).toStrictEqual(
      day3.stories.map((s) => s.tick).toSorted((a, b) => a - b),
    )
    expect(day3.stories.map((s) => s.text)).not.toContain(day3.headline?.text)
  })

  it('gives a day without news a quiet note instead of stories', () => {
    const day4 = editions[0]!
    expect(day4.headline).toBeNull()
    expect(day4.stories).toStrictEqual([])
    expect(day4.quietNote).toEqual(expect.any(String))
    expect(editions.find((e) => e.day === 3)?.quietNote).toBeNull()
  })

  it('lists weather on every day it lasted, including days it only carried over', () => {
    expect(editions.map((e) => e.weather)).toStrictEqual([['Storm'], ['Storm'], ['Storm'], []])
  })

  it('counts trades per day and knows the season', () => {
    expect(editions.map((e) => e.trades)).toStrictEqual([0, 0, 0, 1])
    expect(editions[3]).toMatchObject({ season: 'spring', dayOfSeason: 1, year: 1 })
  })

  it('has a single, quiet edition for a brand new island', () => {
    const world = createWorld(1)
    const first = buildEditions(world.log, world.tick)
    expect(first).toHaveLength(1)
    expect(first[0]).toMatchObject({ day: 1, final: false, headline: null })
  })

  it('works on a real run and gives each day a distinct edition', () => {
    const world = createWorld(4)
    fastForward(world, 10 * 24)
    const real = buildEditions(world.log, world.tick)
    expect(real).toHaveLength(11)
    expect(real.some((e) => e.headline)).toBe(true)
    expect(new Set(real.map((e) => e.day)).size).toBe(11)
  })
})
