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

import type { Action, RejectReason } from './actions.ts'
import type { VillagerId } from './cast.ts'
import type { InventionId } from './inventions.ts'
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
  | { type: 'said'; from: VillagerId; to: VillagerId; text: string }
  | { type: 'reflected'; villager: VillagerId; text: string }

export type LogEntry = { tick: number } & LogEvent

export type LogType = LogEntry['type']

/** Append an entry stamped with the current tick. */
export function record(world: WorldState, event: LogEvent): void {
  world.log.push({ tick: world.tick, ...event })
}
