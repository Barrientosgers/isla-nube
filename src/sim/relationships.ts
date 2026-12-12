/**
 * The relationship web: six villagers on a circle, one line per pair.
 *
 * `buildWeb` turns the world's relationship numbers into nodes and edges a
 * screen can draw. `pairStory` adds what the log can tell about one pair.
 * Both are pure, so they are tested without a browser.
 *
 * Feelings are one-way in the engine (Bruno's opinion of Mei can differ from
 * Mei's of Bruno). The line shows their average; both directions are kept so a
 * detail view can show the difference.
 */

import {
  VILLAGER_IDS,
  type LogEntry,
  type Relationships,
  type VillagerId,
} from '../engine/index.ts'

export type Tier = 'rivals' | 'tense' | 'neutral' | 'friends' | 'close'

export interface WebNode {
  id: VillagerId
  /** Position in a 100 x 100 box, first villager at the top, going clockwise. */
  x: number
  y: number
}

export interface WebEdge {
  a: VillagerId
  b: VillagerId
  /** Average of both directions, -100..100. */
  now: number
  /** How `a` feels about `b`, and the other way round. */
  ab: number
  ba: number
  tier: Tier
  /** 0..1: how strong the bond is, in either direction (for line thickness). */
  strength: number
}

export interface Web {
  nodes: WebNode[]
  edges: WebEdge[]
}

/** Average of both directions, rounded. */
export function mutual(relationships: Relationships, a: VillagerId, b: VillagerId): number {
  return Math.round(((relationships[a][b] ?? 0) + (relationships[b][a] ?? 0)) / 2)
}

export function tierOf(now: number): Tier {
  if (now <= -40) return 'rivals'
  if (now <= -15) return 'tense'
  if (now < 15) return 'neutral'
  if (now < 40) return 'friends'
  return 'close'
}

const round = (n: number) => Math.round(n * 100) / 100

export function buildWeb(relationships: Relationships): Web {
  const count = VILLAGER_IDS.length
  const nodes = VILLAGER_IDS.map((id, i): WebNode => {
    const angle = (i / count) * 2 * Math.PI - Math.PI / 2
    return { id, x: round(50 + 38 * Math.cos(angle)), y: round(50 + 38 * Math.sin(angle)) }
  })

  const edges: WebEdge[] = []
  for (const [i, a] of VILLAGER_IDS.entries())
    for (const b of VILLAGER_IDS.slice(i + 1)) {
      const now = mutual(relationships, a, b)
      edges.push({
        a,
        b,
        now,
        ab: relationships[a][b] ?? 0,
        ba: relationships[b][a] ?? 0,
        tier: tierOf(now),
        strength: Math.min(1, Math.abs(now) / 100),
      })
    }
  return { nodes, edges }
}

export interface PairStory {
  trades: number
  /** Chats still in the log; routine entries are trimmed from old days in saves. */
  recentChats: number
  /** Times one performed with the other in the audience (same trimming applies). */
  recentShows: number
}

export function pairStory(log: LogEntry[], a: VillagerId, b: VillagerId): PairStory {
  const story: PairStory = { trades: 0, recentChats: 0, recentShows: 0 }
  const pair = (x: VillagerId, y: VillagerId) => (x === a && y === b) || (x === b && y === a)
  for (const entry of log) {
    if (entry.type === 'trade' && pair(entry.from, entry.to)) story.trades++
    else if (entry.type === 'action' && entry.action.type === 'talk') {
      if (pair(entry.villager, entry.action.with)) story.recentChats++
    } else if (entry.type === 'performance') {
      const other = entry.by === a ? b : entry.by === b ? a : null
      if (other && entry.audience.includes(other)) story.recentShows++
    }
  }
  return story
}
