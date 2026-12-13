/**
 * Random events: storms, droughts, glowing stones and strangers.
 *
 * At each new day the world rolls (with its seeded RNG) for at most one new
 * event. `triggerEvent` is also the hook for the Storyteller (the island's owner).
 */

import { record } from './log.ts'
import { chance, randInt } from './rng.ts'
import type { Season } from './time.ts'
import { HOURS_PER_DAY } from './time.ts'
import type { ActiveEvent, EventKind, WorldState } from './world.ts'

export const EVENT_KINDS: readonly EventKind[] = ['storm', 'drought', 'glowing-stones', 'stranger']

export interface EventInfo {
  name: string
  description: string
  /** Duration range in days; [0, 0] means it happens at once and is over. */
  days: [number, number]
  /** Chance per day of starting, by season. */
  dailyChance: Record<Season, number>
}

export const EVENTS: Record<EventKind, EventInfo> = {
  storm: {
    name: 'Storm',
    description: 'Wind and rain. No outdoor work, and everyone outside gets colder.',
    days: [1, 2],
    dailyChance: { spring: 0.06, summer: 0.04, autumn: 0.1, winter: 0.12 },
  },
  drought: {
    name: 'Drought',
    description: 'No rain. Food stops growing back.',
    days: [3, 5],
    dailyChance: { spring: 0.02, summer: 0.08, autumn: 0.03, winter: 0 },
  },
  'glowing-stones': {
    name: 'Glowing stones',
    description: 'Strange glowing stones appear in the quarry. The summit glows brighter.',
    days: [2, 2],
    dailyChance: { spring: 0.03, summer: 0.03, autumn: 0.03, winter: 0.03 },
  },
  stranger: {
    name: 'A stranger washes ashore',
    description: 'Someone new is seen near the Old Shipwreck, then vanishes.',
    days: [0, 0],
    dailyChance: { spring: 0.02, summer: 0.02, autumn: 0.02, winter: 0.01 },
  },
}

/** Extra stone that appears in the quarry with the glowing stones. */
export const GLOWING_STONE_BONUS = 20

export function isEventActive(world: WorldState, kind: EventKind): boolean {
  return world.activeEvents.some((e) => e.kind === kind)
}

/**
 * Start an event now. Returns false if the same kind is already happening.
 * `days` overrides the random duration (used by tests and the Storyteller).
 * `byOwner` marks it in the log as the owner's doing.
 */
export function triggerEvent(
  world: WorldState,
  kind: EventKind,
  days?: number,
  byOwner = false,
): boolean {
  if (isEventActive(world, kind)) return false
  const [min, max] = EVENTS[kind].days
  const duration = days ?? (max === 0 ? 0 : randInt(world.rng, min, max))
  const endsTick = world.tick + duration * HOURS_PER_DAY

  if (kind === 'glowing-stones') {
    const quarry = world.places.quarry.stock
    quarry.stone = (quarry.stone ?? 0) + GLOWING_STONE_BONUS
  }
  if (duration > 0) {
    const active: ActiveEvent = { kind, startedTick: world.tick, endsTick }
    if (byOwner) active.owner = true
    world.activeEvents.push(active)
  }
  record(world, { type: 'event-started', event: kind, endsTick }, byOwner)
  return true
}

/** At the start of a day: maybe begin one new event, if none is running. */
export function rollDailyEvent(world: WorldState, season: Season): void {
  if (world.activeEvents.length > 0) return
  for (const kind of EVENT_KINDS) {
    if (chance(world.rng, EVENTS[kind].dailyChance[season])) {
      triggerEvent(world, kind)
      return
    }
  }
}

/** End an ongoing event early. False if that kind is not happening. */
export function endEvent(world: WorldState, kind: EventKind, byOwner = false): boolean {
  if (!isEventActive(world, kind)) return false
  world.activeEvents = world.activeEvents.filter((e) => e.kind !== kind)
  record(world, { type: 'event-ended', event: kind }, byOwner)
  return true
}

/** Remove events whose time is up. */
export function expireEvents(world: WorldState): void {
  const ended = world.activeEvents.filter((e) => e.endsTick <= world.tick)
  if (ended.length === 0) return
  world.activeEvents = world.activeEvents.filter((e) => e.endsTick > world.tick)
  for (const e of ended) record(world, { type: 'event-ended', event: e.kind }, e.owner)
}
