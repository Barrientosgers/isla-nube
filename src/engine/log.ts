/**
 * The event log: a structured record of everything that happens.
 *
 * The newspaper, History Book, "While you were away" recap and replays are all
 * built from this list later, so entries are data (not sentences). Each kind of
 * entry is one member of a union, so TypeScript checks every field.
 *
 * Optional fields are left out rather than set to undefined, so entries survive
 * a JSON round trip unchanged.
 */

import type { CommandKind } from './commandments.ts'
import type { MiracleKind, PrayerNeed } from './miracles.ts'
import type { ProphecyKind } from './prophecies.ts'
import type { Action, RejectReason } from './actions.ts'
import type { VillagerId } from './cast.ts'
import type { InventionId } from './inventions.ts'
import type { Concept } from './language.ts'
import type { Focus } from './minds.ts'
import type { PlaceId } from './places.ts'
import type { Inventory, ResourceKind } from './resources.ts'
import type { Season } from './time.ts'
import type { EventKind, StructureKind, WorldState } from './world.ts'

export type CollapseCause = 'hunger' | 'cold' | 'exhaustion'

export type LogEvent =
  | { type: 'world-created'; seed: number }
  | { type: 'day-started'; day: number; season: Season }
  | {
      type: 'action'
      villager: VillagerId
      action: Action
      gained?: Partial<Inventory>
      spent?: Partial<Inventory>
    }
  | { type: 'rejected'; villager: VillagerId; action: Action; reason: RejectReason }
  | { type: 'arrived'; villager: VillagerId; place: PlaceId }
  | { type: 'collapsed'; villager: VillagerId; cause: CollapseCause }
  | { type: 'recovered'; villager: VillagerId }
  | { type: 'event-started'; event: EventKind; endsTick: number }
  | { type: 'event-ended'; event: EventKind }
  | { type: 'structure-started'; structure: string; kind: StructureKind; by: VillagerId }
  | {
      type: 'structure-completed'
      structure: string
      kind: StructureKind
      builders: VillagerId[]
      residents: VillagerId[]
    }
  | { type: 'fire-out' }
  | {
      type: 'trade'
      from: VillagerId
      to: VillagerId
      give: Partial<Inventory>
      get: Partial<Inventory>
    }
  | { type: 'performance'; by: VillagerId; audience: VillagerId[]; festival: boolean }
  | { type: 'summit-reached'; villager: VillagerId }
  | { type: 'found'; villager: VillagerId; resource: ResourceKind; amount: number }
  | { type: 'invention'; by: VillagerId; invention: InventionId }
  | { type: 'explosion'; by: VillagerId }
  | { type: 'planned'; villager: VillagerId; focus: Focus; target: VillagerId | null; why: string }
  // `island` and `context` are set only while the island language is on. The
  // Translator may read them, never `text`.
  | {
      type: 'said'
      from: VillagerId
      to: VillagerId
      text: string
      island?: string
      context?: Concept[]
    }
  | { type: 'spoke'; from: VillagerId; to: VillagerId; island: string; context: Concept[] }
  | { type: 'reflected'; villager: VillagerId; text: string }
  | { type: 'miracle'; miracle: MiracleKind }
  | { type: 'prayed'; villager: VillagerId; need: PrayerNeed }
  | { type: 'prayer-answered'; villager: VillagerId; need: PrayerNeed }
  | { type: 'prayer-unanswered'; villager: VillagerId; need: PrayerNeed }
  | { type: 'prophesied'; prophecy: ProphecyKind }
  | { type: 'prophecy-fulfilled'; prophecy: ProphecyKind }
  | { type: 'prophecy-broken'; prophecy: ProphecyKind }
  | { type: 'commanded'; command: CommandKind; obey: VillagerId[] }
  | { type: 'gathering'; attendees: VillagerId[]; leader: VillagerId | null }
  | { type: 'washed-ashore'; name: string }
  | { type: 'sailed-away'; name: string }
  | { type: 'visitor-moved'; place: PlaceId }
  | { type: 'visitor-collapsed'; cause: CollapseCause }
  | { type: 'visitor-recovered' }
  | { type: 'revealed'; name: string }
  // The meaning is the answer key: the Translator must never read it.
  | { type: 'word-coined'; concept: Concept; word: string }
  | { type: 'word-changed'; concept: Concept; from: string; to: string }
  | { type: 'suspected'; villager: VillagerId; level: 'wondering' | 'suspects'; name: string }
  | { type: 'visitor-said'; to: VillagerId; text: string }
  | {
      type: 'visitor-answered'
      villager: VillagerId
      text: string
      island?: string
      context?: Concept[]
    }
  | {
      type: 'visitor-action'
      action: Action
      gained?: Partial<Inventory>
      spent?: Partial<Inventory>
    }
  | { type: 'visitor-rejected'; action: Action; reason: RejectReason }
  | {
      type: 'visitor-traded'
      with: VillagerId
      give: Partial<Inventory>
      get: Partial<Inventory>
    }
  | { type: 'whispered'; to: VillagerId; text: string }
  | {
      type: 'whisper-decided'
      villager: VillagerId
      believed: boolean
      /** Who they passed it on to, or null if they kept it to themselves. */
      told: VillagerId | null
      /** Who they now like less, and by how much (null and 0 if nobody). */
      about: VillagerId | null
      drop: number
    }

/**
 * `owner` marks what exists only because the island's owner did something (a
 * whisper, a triggered event, words that followed a whisper), so that a public
 * replay can leave it out.
 */
export type LogEntry = { tick: number; owner?: true } & LogEvent

export type LogType = LogEntry['type']

/** Append an entry stamped with the current tick. */
export function record(world: WorldState, event: LogEvent, byOwner = false): void {
  const entry: LogEntry = { tick: world.tick, ...event }
  if (byOwner) entry.owner = true
  world.log.push(entry)
}
