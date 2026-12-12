/**
 * "While you were away": a summary of what changed during a catch-up.
 *
 * Built only from data: the log entries the catch-up produced, plus a small
 * snapshot of the island taken before it (goal progress and feelings). The
 * WelcomeBack dialog just displays this, and tests can check it directly.
 */

import {
  VILLAGER_IDS,
  allGoalProgress,
  clockAt,
  type LogEntry,
  type Relationships,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'
import { describe } from './happenings.ts'

/** What we need to remember about the island before catching up. */
export interface RecapBefore {
  tick: number
  goals: Record<VillagerId, number>
  relationships: Relationships
}

export interface Moment {
  tick: number
  day: number
  text: string
}

export interface Bond {
  a: VillagerId
  b: VillagerId
  /** How the pair feel about each other now, from -100 to 100 (average of both ways). */
  now: number
  change: number
}

export interface Recap {
  hours: number
  fromDay: number
  toDay: number
  /** The biggest moments, in the order they happened. */
  topMoments: Moment[]
  /** The single biggest moment of each day that had one. */
  headlines: Moment[]
  friendships: Bond[]
  grudges: Bond[]
  goals: { id: VillagerId; before: number; after: number }[]
  counts: { housesBuilt: number; festivals: number; collapses: number; trades: number }
}

export const TOP_MOMENTS = 5
/** How much a pair's feelings must change to be worth mentioning. */
export const BOND_CHANGE_MIN = 5
const BONDS_SHOWN = 3

export function snapshotBefore(world: WorldState): RecapBefore {
  return {
    tick: world.tick,
    goals: allGoalProgress(world),
    relationships: structuredClone(world.relationships),
  }
}

/** How big a story each kind of entry is; unlisted kinds are not news. */
function importance(entry: LogEntry): number {
  switch (entry.type) {
    case 'summit-reached':
      return 100
    case 'invention':
      return 90
    case 'structure-completed':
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

export function buildRecap(before: RecapBefore, world: WorldState, entries: LogEntry[]): Recap {
  const news: (Moment & { score: number; order: number })[] = []
  entries.forEach((entry, order) => {
    const score = importance(entry)
    const text = score > 0 ? describe(entry) : null
    if (text) news.push({ tick: entry.tick, day: clockAt(entry.tick).day, text, score, order })
  })
  const byImportance = (x: (typeof news)[number], y: (typeof news)[number]) =>
    y.score - x.score || x.order - y.order
  const chronological = (x: (typeof news)[number], y: (typeof news)[number]) => x.order - y.order
  const plain = ({ tick, day, text }: Moment): Moment => ({ tick, day, text })

  const topMoments = news.toSorted(byImportance).slice(0, TOP_MOMENTS).toSorted(chronological)

  const bestOfDay = new Map<number, (typeof news)[number]>()
  for (const moment of news.toSorted(byImportance))
    if (!bestOfDay.has(moment.day)) bestOfDay.set(moment.day, moment)
  const headlines = [...bestOfDay.values()].toSorted(chronological)

  const bonds: Bond[] = []
  for (const [i, a] of VILLAGER_IDS.entries())
    for (const b of VILLAGER_IDS.slice(i + 1)) {
      const now = mutual(world.relationships, a, b)
      bonds.push({ a, b, now, change: now - mutual(before.relationships, a, b) })
    }

  const after = allGoalProgress(world)
  return {
    hours: world.tick - before.tick,
    fromDay: clockAt(before.tick).day,
    toDay: clockAt(world.tick).day,
    topMoments: topMoments.map(plain),
    headlines: headlines.map(plain),
    friendships: bonds
      .filter((bond) => bond.change >= BOND_CHANGE_MIN)
      .toSorted((x, y) => y.change - x.change)
      .slice(0, BONDS_SHOWN),
    grudges: bonds
      .filter((bond) => bond.change <= -BOND_CHANGE_MIN)
      .toSorted((x, y) => x.change - y.change)
      .slice(0, BONDS_SHOWN),
    goals: VILLAGER_IDS.map((id) => ({ id, before: before.goals[id], after: after[id] })),
    counts: {
      housesBuilt: entries.filter((e) => e.type === 'structure-completed' && e.kind === 'house')
        .length,
      festivals: entries.filter((e) => e.type === 'performance' && e.festival).length,
      collapses: entries.filter((e) => e.type === 'collapsed').length,
      trades: entries.filter((e) => e.type === 'trade').length,
    },
  }
}

function mutual(relationships: Relationships, a: VillagerId, b: VillagerId): number {
  return Math.round(((relationships[a][b] ?? 0) + (relationships[b][a] ?? 0)) / 2)
}
