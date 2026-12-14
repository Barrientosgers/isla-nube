/**
 * Log compaction: keep saves small without losing the island's history.
 *
 * The log grows by about 140 entries a day. Most are routine ("Mei gathered
 * berries"). Before saving we keep the last few days in full, plus the notable
 * entries (firsts, disasters, festivals...) forever, so the History Book and the
 * "While you were away" recap still have what they need.
 *
 * Safe because the engine only appends to the log and never reads old entries:
 * trimming it cannot change what happens next.
 */

import type { LogEntry, LogType } from './log.ts'
import type { WorldState } from './world.ts'

/** Entry types worth keeping forever. */
const NOTABLE_TYPES: ReadonlySet<LogType> = new Set<LogType>([
  'world-created',
  'day-started',
  'structure-started',
  'structure-completed',
  'summit-reached',
  'invention',
  'explosion',
  'collapsed',
  'event-started',
  'event-ended',
  'fire-out',
  'trade',
  'miracle',
  'gathering',
  'commanded',
  'prophesied',
  'prophecy-fulfilled',
  'prophecy-broken',
  'prayed',
  'prayer-answered',
  'prayer-unanswered',
  'washed-ashore',
  'revealed',
  'word-coined',
  'word-changed',
  'sailed-away',
  'whispered',
  'whisper-decided',
])

/** Full-detail window kept by default, in island days. */
export const KEEP_FULL_DAYS = 7

export function isNotable(entry: LogEntry): boolean {
  // Only festival performances are history; everyday songs are not.
  if (entry.type === 'performance') return entry.festival
  return NOTABLE_TYPES.has(entry.type)
}

/** The log with old routine entries removed. Does not change `world`. */
export function compactLog(world: WorldState, keepDays = KEEP_FULL_DAYS): LogEntry[] {
  const cutoff = world.tick - keepDays * 24
  return world.log.filter((entry) => entry.tick >= cutoff || isNotable(entry))
}
