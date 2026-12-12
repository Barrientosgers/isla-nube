import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { compactLog, createWorld, tickAtStartOfDay, type LogEntry } from '../engine/index.ts'
import { buildHistory } from './history.ts'

const at = (day: number, hour = 12) => tickAtStartOfDay(day) + hour
const house = (day: number): LogEntry => ({
  tick: at(day),
  type: 'structure-completed',
  structure: `s${day}`,
  kind: 'house',
  builders: ['bruno'],
  residents: ['bruno', 'mei'],
})
const festival = (day: number): LogEntry => ({
  tick: at(day, 20),
  type: 'performance',
  by: 'coco',
  audience: ['mei', 'tavi'],
  festival: true,
})

describe('buildHistory', () => {
  it('marks the first house as a first and later ones as milestones', () => {
    const book = buildHistory([house(2), house(5)])
    expect(book.map((b) => [b.title, b.first, b.day])).toStrictEqual([
      ['First house', true, 2],
      ['Another house', false, 5],
    ])
  })

  it('lists things like festivals only once', () => {
    const book = buildHistory([festival(3), festival(4), festival(9)])
    expect(book.map((b) => b.title)).toStrictEqual(['First festival'])
  })

  it('lists the first of each kind of weather separately', () => {
    const storm = (day: number): LogEntry => ({
      tick: at(day),
      type: 'event-started',
      event: 'storm',
      endsTick: at(day + 1),
    })
    const drought: LogEntry = {
      tick: at(6),
      type: 'event-started',
      event: 'drought',
      endsTick: at(8),
    }
    const book = buildHistory([storm(2), storm(4), drought])
    expect(book.map((b) => b.title)).toStrictEqual(['First storm', 'First drought'])
  })

  it('words the first trade itself and ignores routine entries', () => {
    const book = buildHistory([
      { tick: at(1), type: 'arrived', villager: 'tavi', place: 'river' },
      { tick: at(2), type: 'action', villager: 'mei', action: { type: 'talk', with: 'bruno' } },
      {
        tick: at(3),
        type: 'trade',
        from: 'tavi',
        to: 'mei',
        give: { food: 1 },
        get: { shells: 1 },
      },
      {
        tick: at(4),
        type: 'trade',
        from: 'mei',
        to: 'tavi',
        give: { shells: 1 },
        get: { food: 1 },
      },
    ])
    expect(book).toHaveLength(1)
    expect(book[0]).toMatchObject({
      title: 'First trade',
      text: 'Tavi and Mei made the first trade on the island.',
      day: 3,
    })
  })

  it('records the date, in story order', () => {
    const [entry] = buildHistory([house(9)])
    expect(entry).toMatchObject({ day: 9, season: 'summer', dayOfSeason: 2, year: 1 })
  })

  it('is empty on a brand new island', () => {
    expect(buildHistory(createWorld(1).log)).toStrictEqual([])
  })

  it('is the same after the log is compacted, even for old days', () => {
    const world = createWorld(4)
    fastForward(world, 20 * 24)
    const full = buildHistory(world.log)
    expect(full.length).toBeGreaterThan(0)
    expect(buildHistory(compactLog(world, 2))).toStrictEqual(full)
  })
})
