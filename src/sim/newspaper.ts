/**
 * The Nube Times: one edition per island day, built from the log.
 *
 * Pure functions of the log, like the recap. Wording is templated for now (the
 * sentences come from happenings.ts); when villagers can really talk, the same
 * structure can carry their words.
 *
 * Only counts that survive log compaction are shown (trades are kept forever,
 * everyday talk is not), so an old edition never reports a number that is wrong
 * just because the routine entries were trimmed.
 */

import {
  EVENTS,
  HOURS_PER_DAY,
  clockAt,
  tickAtStartOfDay,
  type LogEntry,
  type Season,
} from '../engine/index.ts'
import { byImportance, chronological, newsItems, type NewsItem } from './news.ts'

/** Stories printed below the headline. */
export const STORIES_PER_EDITION = 3

const QUIET_DAYS = [
  'A quiet day on the island. Nothing much to report.',
  'The village went about its business. No news today.',
  'Calm skies, calm villagers, and a very short newspaper.',
  'Not a lot happened today, and everyone seems fine with that.',
]

export interface Edition {
  day: number
  year: number
  season: Season
  dayOfSeason: number
  /** False for today: the day is not over, so more news may still come. */
  final: boolean
  headline: NewsItem | null
  /** The next biggest stories, in the order they happened. */
  stories: NewsItem[]
  /** Names of weather and other events that were active at some point in the day. */
  weather: string[]
  trades: number
  /** Printed instead of stories on a day without news. */
  quietNote: string | null
}

/** Every edition so far, newest first. `tick` is the current time. */
export function buildEditions(log: LogEntry[], tick: number): Edition[] {
  const today = clockAt(tick).day
  const newsByDay = new Map<number, NewsItem[]>()
  for (const item of newsItems(log)) {
    const items = newsByDay.get(item.day)
    if (items) items.push(item)
    else newsByDay.set(item.day, [item])
  }

  const events = log.filter((e) => e.type === 'event-started')
  const tradesByDay = new Map<number, number>()
  for (const entry of log)
    if (entry.type === 'trade') {
      const day = clockAt(entry.tick).day
      tradesByDay.set(day, (tradesByDay.get(day) ?? 0) + 1)
    }

  const editions: Edition[] = []
  for (let day = today; day >= 1; day--) {
    const dayStart = tickAtStartOfDay(day)
    const dayEnd = dayStart + HOURS_PER_DAY
    const ranked = (newsByDay.get(day) ?? []).toSorted(byImportance)
    const [headline = null, ...rest] = ranked
    const clock = clockAt(dayStart)

    const weather = events
      .filter((e) => e.tick < dayEnd && Math.max(e.endsTick, e.tick + 1) > dayStart)
      .map((e) => EVENTS[e.event].name)

    editions.push({
      day,
      year: clock.year,
      season: clock.season,
      dayOfSeason: clock.dayOfSeason,
      final: day < today,
      headline,
      stories: rest.slice(0, STORIES_PER_EDITION).toSorted(chronological),
      weather: [...new Set(weather)],
      trades: tradesByDay.get(day) ?? 0,
      quietNote: headline ? null : QUIET_DAYS[day % QUIET_DAYS.length]!,
    })
  }
  return editions
}
