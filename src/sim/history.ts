/**
 * The History Book: the island's firsts and milestones, oldest first.
 *
 * Pure function of the log, like the recap and the newspaper. It only reads
 * entry types that log compaction keeps forever (see engine/compact.ts), so the
 * book is complete even for days whose routine entries were trimmed.
 *
 * A "first" is the first time something happened (first house, first storm...).
 * Some things stay interesting every time (every house, every invention, every
 * villager who reaches the summit), so those are listed again as milestones.
 * Everything else is listed only once, or the book would be full of festivals.
 */

import {
  CAST,
  EVENTS,
  clockAt,
  type LogEntry,
  type Season,
  type VillagerId,
} from '../engine/index.ts'
import { describe } from './happenings.ts'

export interface HistoryEntry {
  tick: number
  day: number
  year: number
  season: Season
  dayOfSeason: number
  /** "First house", "Another house"... */
  title: string
  text: string
  /** True the first time this kind of thing happened. */
  first: boolean
}

interface Rule {
  /** Entries with the same key are the same kind of thing. */
  key: string
  first: string
  /** Title for later ones; if missing, only the first is listed. */
  again?: string
}

const name = (id: VillagerId) => CAST[id].name

function ruleOf(entry: LogEntry): Rule | null {
  switch (entry.type) {
    case 'structure-completed':
      if (entry.kind === 'house')
        return { key: 'house', first: 'First house', again: 'Another house' }
      if (entry.kind === 'fire') return { key: 'fire', first: 'The village fire is lit' }
      return {
        key: entry.kind,
        first: entry.kind === 'shrine' ? 'The first shrine' : 'The first church',
      }
    case 'summit-reached':
      return {
        key: 'summit',
        first: 'First to reach the summit',
        again: 'Another climber reaches the summit',
      }
    case 'invention':
      return { key: 'invention', first: 'First invention', again: 'Another invention' }
    case 'performance':
      return entry.festival ? { key: 'festival', first: 'First festival' } : null
    case 'collapsed':
      return { key: 'collapse', first: 'First collapse' }
    case 'explosion':
      return { key: 'explosion', first: 'First explosion' }
    case 'trade':
      return { key: 'trade', first: 'First trade' }
    case 'washed-ashore':
      return { key: 'newcomer', first: 'A newcomer arrives' }
    case 'revealed':
      return { key: 'revealed', first: 'The Creator is revealed' }
    case 'fire-out':
      return { key: 'fire-out', first: 'The fire goes out for the first time' }
    case 'event-started':
      return {
        key: `event:${entry.event}`,
        first: `First ${EVENTS[entry.event].name.toLowerCase()}`,
      }
    default:
      return null
  }
}

/** The trade has no line in the ticker (trades are too frequent), so the book words it itself. */
function textOf(entry: LogEntry): string | null {
  if (entry.type === 'trade')
    return `${name(entry.from)} and ${name(entry.to)} made the first trade on the island.`
  return describe(entry)
}

export function buildHistory(log: LogEntry[]): HistoryEntry[] {
  const seen = new Set<string>()
  const book: HistoryEntry[] = []
  for (const entry of log) {
    const rule = ruleOf(entry)
    if (!rule) continue
    const first = !seen.has(rule.key)
    seen.add(rule.key)
    const title = first ? rule.first : rule.again
    const text = title ? textOf(entry) : null
    if (!title || !text) continue
    const clock = clockAt(entry.tick)
    book.push({
      tick: entry.tick,
      day: clock.day,
      year: clock.year,
      season: clock.season,
      dayOfSeason: clock.dayOfSeason,
      title,
      text,
      first,
    })
  }
  return book
}
