import { describe, expect, it } from 'vitest'
import {
  createWorld,
  recordSaid,
  tickAtStartOfDay,
  triggerEvent,
  type LogEntry,
} from '../engine/index.ts'
import { angelReport, reportMailLink, reportSections } from './angel.ts'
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

describe('the angel\u2019s report', () => {
  it('is quiet on a new island', () => {
    const report = angelReport(createWorld(1))
    expect(report).toStrictEqual({ day: 1, news: [], unusual: [], gossip: [] })
    expect(reportSections(report).map((s) => s.lines.length)).toStrictEqual([1, 1, 1])
  })

  it('picks recent news and troubles, and quotes gossip word for word', () => {
    const world = createWorld(1)
    world.tick = tickAtStartOfDay(5) + 12
    world.log.push(
      { tick: tickAtStartOfDay(1), type: 'summit-reached', villager: 'luma' },
      { tick: tickAtStartOfDay(4), type: 'invention', by: 'gizmo', invention: 'clay-stove' },
    )
    world.villagers.mei.needs.food = 5
    world.relationships.coco.gizmo = -10
    recordSaid(world, 'coco', 'mei', 'Hello, friend.')
    recordSaid(world, 'tavi', 'mei', 'Bruno hides shells, you know.')
    recordSaid(world, 'bruno', 'mei', 'Nice day.')
    const report = angelReport(world)
    expect(report.news).toHaveLength(1)
    expect(report.news[0]).toContain('Day 4')
    expect(report.unusual).toContain('Mei is very hungry.')
    expect(report.unusual).toContain('Coco has turned against Gizmo.')
    expect(report.gossip[0]).toBe('Tavi to Mei: "Bruno hides shells, you know."')
  })

  it('says plainly that an event is still going on', () => {
    const world = createWorld(1)
    triggerEvent(world, 'drought', 3)
    expect(angelReport(world).unusual).toContain('There is a drought.')
  })

  it('makes a mail link that is safe and not too long', () => {
    const report = { day: 2, news: ['x'.repeat(5000)], unusual: [], gossip: [] }
    const link = reportMailLink('me@example.com&bcc=x@y.z', report, 'Hello & welcome')
    expect(link.startsWith('mailto:me%40example.com%26bcc%3Dx%40y.z?subject=')).toBe(true)
    expect(link).toContain('Hello%20%26%20welcome')
    expect(decodeURIComponent(link.split('&body=')[1]!).length).toBeLessThanOrEqual(1800)
  })
})
