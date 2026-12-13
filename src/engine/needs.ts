/**
 * Needs: food, warmth, happiness and energy, each from 0 to 100.
 *
 * Applied once per hour to every villager, after their action. Nobody dies:
 * at 0 food or warmth a villager collapses for half a day, then recovers with
 * a little food and warmth (the island is harsh, not cruel).
 */

import { VILLAGER_IDS } from './cast.ts'
import { isEventActive } from './events.ts'
import { hasInvention } from './inventions.ts'
import { record, type CollapseCause } from './log.ts'
import { completeFire, homeOf } from './structures.ts'
import type { Clock, Season } from './time.ts'
import { clamp, type Needs, type VillagerState, type WorldState } from './world.ts'

export const FOOD_PER_HOUR = { awake: 2, asleep: 1 }
export const ENERGY_PER_HOUR = { awake: -3, asleep: 10 }
/** Food need restored by eating one unit of food. */
export const FOOD_PER_MEAL = 25

/** Warmth change per hour for someone outdoors, by season and time of day. */
export const WARMTH_OUTDOORS: Record<Season, { day: number; night: number }> = {
  spring: { day: 2, night: -1 },
  summer: { day: 3, night: 0 },
  autumn: { day: 0, night: -2 },
  winter: { day: -3, night: -5 },
}
export const WARMTH_SHELTERED = 4
/** Per hour, happiness drifts back toward 50 by this much. */
export const HAPPINESS_DRIFT = 0.5
export const STORM_CHILL = -2

/** Below this, a need starts to hurt happiness. */
export const LOW_NEED = 25
/** Below this much food, a villager counts as hungry for Mei's goal. */
export const HUNGRY = 20

export const COLLAPSE = {
  hours: { hunger: 12, cold: 12, exhaustion: 4 } satisfies Record<CollapseCause, number>,
  happinessLoss: { hunger: 20, cold: 20, exhaustion: 5 } satisfies Record<CollapseCause, number>,
  /** The minimum food and warmth a villager wakes up with. */
  recoverTo: { food: 15, warmth: 30 },
}

/** Sheltered = in the Village and either in a finished home or by a burning fire. */
export function isSheltered(world: WorldState, v: VillagerState): boolean {
  if (v.travel !== null || v.location !== 'village') return false
  if (homeOf(world, v.id)?.complete) return true
  return world.fireLit
}

/**
 * Decide whether the village fire burns this hour, and use up its wood.
 * It burns on cold nights (autumn and winter) when someone in the Village has
 * no finished home. It takes 1 wood every 2 hours (every 4 with the clay stove).
 */
export function updateFire(world: WorldState, clock: Clock): void {
  const wasLit = world.fireLit
  const fire = completeFire(world)
  const guest = world.visitor
  const someoneNeedsIt =
    (guest !== null && guest.travel === null && guest.location === 'village') ||
    VILLAGER_IDS.some((id) => {
      const v = world.villagers[id]
      return v.travel === null && v.location === 'village' && !homeOf(world, id)?.complete
    })
  const coldNight = clock.isNight && WARMTH_OUTDOORS[clock.season].night <= -2
  if (!fire || !coldNight || !someoneNeedsIt) {
    world.fireLit = false
    return
  }
  const every = hasInvention(world, 'clay-stove') ? 4 : 2
  const fuel = clock.hour % every === 0 ? 1 : 0
  if (world.stockpile.wood >= fuel) {
    world.stockpile.wood -= fuel
    world.fireLit = true
  } else {
    world.fireLit = false
    if (wasLit) record(world, { type: 'fire-out' })
  }
}

/** Apply one hour of needs to a villager. */
export function applyNeeds(
  world: WorldState,
  v: VillagerState,
  clock: Clock,
  asleep: boolean,
): void {
  changeNeeds(world, v.needs, clock, asleep, isSheltered(world, v))
  if (v.needs.food < HUNGRY) world.milestones.hungryToday = true
}

/** One hour of hunger, tiredness, weather and mood on anyone's needs. */
export function changeNeeds(
  world: WorldState,
  n: Needs,
  clock: Clock,
  asleep: boolean,
  sheltered: boolean,
): void {
  n.food -= asleep ? FOOD_PER_HOUR.asleep : FOOD_PER_HOUR.awake
  n.energy += asleep ? ENERGY_PER_HOUR.asleep : ENERGY_PER_HOUR.awake

  if (sheltered) {
    n.warmth += WARMTH_SHELTERED
  } else {
    const rates = WARMTH_OUTDOORS[clock.season]
    n.warmth += clock.isNight ? rates.night : rates.day
    if (isEventActive(world, 'storm')) n.warmth += STORM_CHILL
  }

  // Happiness drifts back toward 50, and suffers when needs are low.
  if (n.happiness > 50) n.happiness = Math.max(50, n.happiness - HAPPINESS_DRIFT)
  else if (n.happiness < 50) n.happiness = Math.min(50, n.happiness + HAPPINESS_DRIFT)
  if (n.food < LOW_NEED) n.happiness -= 1
  if (n.warmth < LOW_NEED) n.happiness -= 1
  if (n.energy < 15) n.happiness -= 0.5

  n.food = clamp(n.food)
  n.warmth = clamp(n.warmth)
  n.energy = clamp(n.energy)
  n.happiness = clamp(n.happiness)
}

/** What has run out, if anything. */
export function collapseCause(n: Needs): CollapseCause | null {
  if (n.food <= 0) return 'hunger'
  if (n.warmth <= 0) return 'cold'
  if (n.energy <= 0) return 'exhaustion'
  return null
}

/** Put anyone's body into a collapse. */
export function collapseBody(
  v: Pick<VillagerState, 'travel' | 'needs' | 'collapsedHours'>,
  cause: CollapseCause,
): void {
  // A collapsed traveler stops where they started.
  v.travel = null
  v.collapsedHours = COLLAPSE.hours[cause]
  v.needs.happiness = clamp(v.needs.happiness - COLLAPSE.happinessLoss[cause])
  v.needs.food = Math.max(v.needs.food, COLLAPSE.recoverTo.food)
  v.needs.warmth = Math.max(v.needs.warmth, COLLAPSE.recoverTo.warmth)
}

/** Collapse a villager whose food, warmth or energy ran out. */
export function checkCollapse(world: WorldState, v: VillagerState): void {
  if (v.collapsedHours > 0) return
  const cause = collapseCause(v.needs)
  if (cause === null) return
  collapseBody(v, cause)
  record(world, { type: 'collapsed', villager: v.id, cause })
}
