/**
 * What counts as news, and how big a story it is.
 *
 * One place decides this, so the "While you were away" recap, The Nube Times and
 * the History Book always agree about what mattered. Everything is a pure
 * function of log entries, which is what makes replays and viewer mode cheap
 * later: any list of entries can be turned into news.
 */

import { clockAt, type LogEntry } from '../engine/index.ts'
import { describe } from './happenings.ts'

export interface NewsItem {
  tick: number
  day: number
  text: string
  /** How big the story is (higher is bigger). */
  score: number
  /** Position in the entries it came from; breaks ties and restores story order. */
  order: number
}

/** How big a story each kind of entry is; unlisted kinds are not news. */
export function importance(entry: LogEntry): number {
  switch (entry.type) {
    case 'summit-reached':
      return 100
    case 'revealed':
      return 95
    case 'washed-ashore':
      return 45
    case 'sailed-away':
      return 25
    case 'suspected':
      return entry.level === 'suspects' ? 30 : 0
    case 'invention':
      return 90
    case 'structure-completed':
      if (entry.kind === 'church') return 85
      return entry.kind === 'house' ? 80 : 60
    case 'performance':
      return entry.festival ? 70 : 0
    case 'explosion':
      return 50
    case 'collapsed':
      return 40
    case 'event-started':
      return 35
    case 'fire-out':
      return 30
    case 'structure-started':
      return 20
    default:
      return 0
  }
}

/** The newsworthy entries, in the order given, each with its sentence and score. */
export function newsItems(entries: LogEntry[]): NewsItem[] {
  const news: NewsItem[] = []
  entries.forEach((entry, order) => {
    const score = importance(entry)
    const text = score > 0 ? describe(entry) : null
    if (text) news.push({ tick: entry.tick, day: clockAt(entry.tick).day, text, score, order })
  })
  return news
}

/** Sort comparator: biggest story first; on a tie, whichever happened first. */
export const byImportance = (x: NewsItem, y: NewsItem): number =>
  y.score - x.score || x.order - y.order

/** Sort comparator: the order things happened. */
export const chronological = (x: NewsItem, y: NewsItem): number => x.order - y.order
