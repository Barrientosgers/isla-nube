/**
 * Helpers shared by engine tests. Because the world is plain data, a test can
 * set up any situation directly (move a villager, fill a pocket, jump to winter).
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import type { PlaceId } from './places.ts'
import type { Inventory } from './resources.ts'
import { step, type ActionMap, type StepOptions } from './step.ts'
import { tickAtStartOfDay } from './time.ts'
import { createWorld, type WorldState } from './world.ts'

export const CALM: StepOptions = { randomEvents: false }

/** A fresh world with everyone well fed, warm and rested, so needs don't interfere. */
export function testWorld(seed = 1): WorldState {
  const world = createWorld(seed)
  for (const id of VILLAGER_IDS) {
    world.villagers[id].needs = { food: 80, warmth: 80, happiness: 50, energy: 80 }
  }
  return world
}

export function put(world: WorldState, id: VillagerId, place: PlaceId): void {
  world.villagers[id].location = place
  world.villagers[id].travel = null
}

export function give(world: WorldState, id: VillagerId, goods: Partial<Inventory>): void {
  const inv = world.villagers[id].inventory
  for (const [k, n] of Object.entries(goods) as [keyof Inventory, number][]) inv[k] += n
}

/** Jump the clock to a given day and hour. */
export function setTime(world: WorldState, day: number, hour: number): void {
  world.tick = tickAtStartOfDay(day) + hour
}

/** Run one hour with one villager acting and returns the new log entries. */
export function act(world: WorldState, id: VillagerId, action: unknown, options = CALM) {
  return step(world, { [id]: action }, options)
}

/** Run several hours, asking `policy` for actions each hour. */
export function runHours(
  world: WorldState,
  hours: number,
  policy: (world: WorldState) => ActionMap = () => ({}),
  options = CALM,
): void {
  for (let i = 0; i < hours; i++) step(world, policy(world), options)
}
