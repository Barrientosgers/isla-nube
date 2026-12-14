/**
 * step(): advance the world by one hour.
 *
 * Synchronous and pure (apart from mutating the world it is given): the same
 * world plus the same actions always gives the same next world. Brains, which
 * may be slow (an AI model), run *outside* this function and hand in their
 * chosen actions.
 *
 * Order of one hour:
 *  1. Resolve each available villager's action, in a seeded random order
 *     (so no villager always gets first pick of the berries).
 *  2. Walkers advance; arrivals are logged.
 *  3. The village fire burns (or goes out).
 *  4. Needs change; collapses happen; collapsed villagers recover.
 *  5. The clock advances; events whose time is up end. At midnight: regrowth, hunger streak, new events.
 */

import {
  defaultAcceptTrade,
  parseAction,
  resolveAction,
  type TickContext,
  type TradeJudge,
} from './actions.ts'
import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import { expireEvents, isEventActive, rollDailyEvent } from './events.ts'
import { coinFromEvents } from './language.ts'
import { record, type LogEntry } from './log.ts'
import { fadeFaith, offerPrayers, PRAYER_HOUR } from './miracles.ts'
import { applyNeeds, checkCollapse, updateFire } from './needs.ts'
import { checkProphecies } from './prophecies.ts'
import { PLACES, PLACE_IDS } from './places.ts'
import { fadeSuspicion } from './suspicion.ts'
import { randInt } from './rng.ts'
import { speakFromEvents } from './speech.ts'
import { clockAt, type Season } from './time.ts'
import { passVisitorHour, resolveVisitorAction } from './visitor.ts'
import { isAvailable, type WorldState } from './world.ts'
import { GATHERING_HOUR, holdGathering } from './worship.ts'

/** One proposed action per villager. Values are untrusted and get parsed. */
export type ActionMap = Partial<Record<VillagerId, unknown>>

export interface StepOptions {
  /** How trade offers are answered. Defaults to the rule-based judge. */
  acceptTrade?: TradeJudge
  /** Roll for random events at midnight. Defaults to true; tests turn it off. */
  randomEvents?: boolean
  /** The visitor's action this hour, if any. Untrusted, like the others. */
  visitor?: unknown
}

/** Advance one hour. Returns the log entries written during this hour. */
export function step(
  world: WorldState,
  actions: ActionMap = {},
  options: StepOptions = {},
): LogEntry[] {
  const firstNew = world.log.length
  const startTick = world.tick
  const clock = clockAt(world.tick)

  const ctx: TickContext = {
    clock,
    asleep: new Set(),
    acceptTrade: options.acceptTrade ?? defaultAcceptTrade,
  }
  const wasCollapsed = new Set(VILLAGER_IDS.filter((id) => world.villagers[id].collapsedHours > 0))
  for (const id of wasCollapsed) ctx.asleep.add(id)

  const visitorSleeps = resolveVisitorAction(world, options.visitor)

  // Who may act is decided once, before anyone moves.
  const ready = VILLAGER_IDS.filter((id) => isAvailable(world.villagers[id]))
  for (const id of shuffled(world, ready)) {
    const proposed = actions[id]
    if (proposed === undefined) continue
    const action = parseAction(proposed)
    if (action === null) {
      record(world, { type: 'rejected', villager: id, action: { type: 'idle' }, reason: 'invalid' })
      continue
    }
    resolveAction(world, world.villagers[id], action, ctx)
  }

  advanceTravel(world)
  updateFire(world, clock)

  for (const id of VILLAGER_IDS) {
    const v = world.villagers[id]
    applyNeeds(world, v, clock, ctx.asleep.has(id))
    if (wasCollapsed.has(id)) {
      v.collapsedHours -= 1
      if (v.collapsedHours === 0) record(world, { type: 'recovered', villager: id })
    } else {
      checkCollapse(world, v)
    }
  }

  passVisitorHour(world, clock, visitorSleeps)

  world.tick += 1
  expireEvents(world)
  const next = clockAt(world.tick)
  if (next.hour === GATHERING_HOUR) holdGathering(world)
  if (next.hour === PRAYER_HOUR) offerPrayers(world)
  if (next.hour === 0) startNewDay(world, next.day, next.season, options.randomEvents ?? true)

  checkProphecies(world)
  coinFromEvents(world, startTick)
  speakFromEvents(world, world.log.slice(firstNew))

  return world.log.slice(firstNew)
}

/** Fisher-Yates shuffle driven by the world's seeded RNG. */
function shuffled<T>(world: WorldState, items: readonly T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(world.rng, 0, i)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function advanceTravel(world: WorldState): void {
  for (const id of VILLAGER_IDS) {
    const v = world.villagers[id]
    if (v.travel === null) continue
    v.travel.hoursLeft -= 1
    if (v.travel.hoursLeft <= 0) {
      v.location = v.travel.to
      v.travel = null
      record(world, { type: 'arrived', villager: id, place: v.location })
    }
  }
}

function startNewDay(world: WorldState, day: number, season: Season, randomEvents: boolean) {
  // Resources regrow (food doesn't during a drought). Stock above max (e.g.
  // glowing stones) is left alone rather than cut back.
  const drought = isEventActive(world, 'drought')
  for (const placeId of PLACE_IDS) {
    const stock = world.places[placeId].stock
    for (const source of PLACES[placeId].sources) {
      if (drought && source.resource === 'food') continue
      const current = stock[source.resource] ?? 0
      if (current < source.max) {
        stock[source.resource] = Math.min(source.max, current + source.regrowPerDay[season])
      }
    }
  }

  const m = world.milestones
  m.noHungerStreak = m.hungryToday ? 0 : m.noHungerStreak + 1
  m.hungryToday = false

  fadeFaith(world)
  fadeSuspicion(world)
  record(world, { type: 'day-started', day, season })
  if (randomEvents) rollDailyEvent(world, season)
}
