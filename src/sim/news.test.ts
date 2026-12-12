import { describe, expect, it } from 'vitest'
import { tickAtStartOfDay, type LogEntry } from '../engine/index.ts'
import { byImportance, chronological, importance, newsItems } from './news.ts'

const at = (day: number, hour = 12) => tickAtStartOfDay(day) + hour

const entries: LogEntry[] = [
  { tick: at(1), type: 'structure-started', structure: 's1', kind: 'house', by: 'bruno' },
  { tick: at(1, 3), type: 'arrived', villager: 'tavi', place: 'river' },
  { tick: at(2), type: 'summit-reached', villager: 'luma' },
  { tick: at(2, 5), type: 'performance', by: 'coco', audience: ['mei'], festival: false },
  { tick: at(3), type: 'collapsed', villager: 'mei', cause: 'cold' },
]

describe('importance', () => {
  it('ranks the summit above an invention above a house above a collapse', () => {
    const score = (e: LogEntry) => importance(e)
    expect(score(entries[2]!)).toBeGreaterThan(
      score({ tick: 0, type: 'invention', by: 'gizmo', invention: 'clay-stove' }),
    )
    expect(
      score({ tick: 0, type: 'invention', by: 'gizmo', invention: 'clay-stove' }),
    ).toBeGreaterThan(
      score({
        tick: 0,
        type: 'structure-completed',
        structure: 's1',
        kind: 'house',
        builders: ['bruno'],
        residents: [],
      }),
    )
    expect(score(entries[4]!)).toBeGreaterThan(score(entries[0]!))
  })

  it('treats routine entries and ordinary performances as not news', () => {
    expect(importance(entries[1]!)).toBe(0)
    expect(importance(entries[3]!)).toBe(0)
  })
})

describe('newsItems', () => {
  it('keeps only newsworthy entries, with day, sentence and original position', () => {
    const news = newsItems(entries)
    expect(news.map((n) => [n.day, n.order])).toStrictEqual([
      [1, 0],
      [2, 2],
      [3, 4],
    ])
    expect(news[1]?.text).toBe('Luma reached the glowing summit of Pico Nube!')
  })

  it('sorts by importance (ties: earlier first) and back into story order', () => {
    const news = newsItems(entries)
    expect(news.toSorted(byImportance).map((n) => n.order)).toStrictEqual([2, 4, 0])
    expect(
      news
        .toSorted(byImportance)
        .toSorted(chronological)
        .map((n) => n.order),
    ).toStrictEqual([0, 2, 4])
  })

  it('returns nothing for a quiet stretch', () => {
    expect(newsItems([])).toStrictEqual([])
  })
})
