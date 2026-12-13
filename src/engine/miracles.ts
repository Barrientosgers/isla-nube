/**
 * Miracles and faith: what the Creator (the island's owner) can do to the world,
 * and how much each villager has come to believe there is someone doing it.
 *
 * Faith is a number from 0 to 100 per villager. It only moves once the Creator
 * has acted, so an island nobody touches stays as it was. A miracle of the same
 * kind repeated within a few days impresses nobody, and long silence makes faith
 * fade. Everything here is the owner's doing and is marked so in the log.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import { endEvent, isEventActive } from './events.ts'
import { record } from './log.ts'
import { PLACES } from './places.ts'
import { HOURS_PER_DAY } from './time.ts'
import { clamp, type WorldState } from './world.ts'

export const MIRACLE_KINDS = ['rain', 'harvest', 'calm', 'lightning'] as const

export type MiracleKind = (typeof MIRACLE_KINDS)[number]

export interface Faith {
  levels: Record<VillagerId, number>
  /** When the Creator last acted, or null if never. */
  lastActTick: number | null
  lastMiracle: Partial<Record<MiracleKind, number>>
}

/** How each miracle moves faith. Lightning is the cruel one. */
const FAITH_FROM: Record<MiracleKind, number> = {
  rain: 12,
  harvest: 8,
  calm: 12,
  lightning: -10,
}

const START_FAITH = 30
/** Luma starts doubtful and is moved only half as much. */
const SKEPTIC: VillagerId = 'luma'
const SKEPTIC_START = 10
/** The same miracle within this many days earns no more faith. */
export const REPEAT_DAYS = 3
/** After this many days without a miracle, faith fades by one a day. */
export const SILENCE_DAYS = 4
const HARVEST_FOOD = 30
/** A blessed harvest may overfill the bushes by this much. */
const HARVEST_OVERFLOW = 20
const LIGHTNING_WOOD = 10

export type MiracleResult = { ok: true } | { ok: false; reason: string }

export function emptyFaith(): Faith {
  const levels = {} as Record<VillagerId, number>
  for (const id of VILLAGER_IDS) levels[id] = id === SKEPTIC ? SKEPTIC_START : START_FAITH
  return { levels, lastActTick: null, lastMiracle: {} }
}

/** Why this miracle would do nothing right now, or null if it can be performed. */
export function miracleProblem(world: WorldState, kind: MiracleKind): string | null {
  switch (kind) {
    case 'rain':
      return isEventActive(world, 'drought') ? null : 'there is no drought'
    case 'calm':
      return isEventActive(world, 'storm') ? null : 'there is no storm'
    case 'harvest': {
      const source = PLACES['berry-fields'].sources.find((s) => s.resource === 'food')
      const stock = world.places['berry-fields'].stock.food ?? 0
      return stock < (source?.max ?? 0) ? null : 'the berry bushes are already full'
    }
    case 'lightning':
      return world.stockpile.wood > 0 || (world.places.forest.stock.wood ?? 0) > 0
        ? null
        : 'there is nothing to burn'
  }
}

export function performMiracle(world: WorldState, kind: MiracleKind): MiracleResult {
  if (!MIRACLE_KINDS.includes(kind)) return { ok: false, reason: 'no such miracle' }
  const problem = miracleProblem(world, kind)
  if (problem) return { ok: false, reason: problem }

  record(world, { type: 'miracle', miracle: kind }, true)
  if (kind === 'rain') endEvent(world, 'drought', true)
  if (kind === 'calm') endEvent(world, 'storm', true)
  if (kind === 'harvest') bless(world)
  if (kind === 'lightning') strike(world)
  moveFaith(world, kind)
  return { ok: true }
}

function bless(world: WorldState): void {
  const source = PLACES['berry-fields'].sources.find((s) => s.resource === 'food')
  const stock = world.places['berry-fields'].stock
  stock.food = Math.min((source?.max ?? 0) + HARVEST_OVERFLOW, (stock.food ?? 0) + HARVEST_FOOD)
}

/** Burns stored wood, or trees if none is stored. It never touches a villager. */
function strike(world: WorldState): void {
  if (world.stockpile.wood > 0) {
    world.stockpile.wood = Math.max(0, world.stockpile.wood - LIGHTNING_WOOD)
    return
  }
  const forest = world.places.forest.stock
  forest.wood = Math.max(0, (forest.wood ?? 0) - LIGHTNING_WOOD)
}

function moveFaith(world: WorldState, kind: MiracleKind): void {
  const { faith } = world
  const last = faith.lastMiracle[kind]
  const repeated = last !== undefined && world.tick - last < REPEAT_DAYS * HOURS_PER_DAY
  const change = repeated && FAITH_FROM[kind] > 0 ? 0 : FAITH_FROM[kind]
  for (const id of VILLAGER_IDS) {
    const felt = id === SKEPTIC ? change / 2 : change
    faith.levels[id] = clamp(faith.levels[id] + felt)
  }
  faith.lastMiracle[kind] = world.tick
  faith.lastActTick = world.tick
}

/** Once a day: faith fades if the Creator has been silent for long. */
export function fadeFaith(world: WorldState): void {
  const { faith } = world
  if (faith.lastActTick === null) return
  if (world.tick - faith.lastActTick < SILENCE_DAYS * HOURS_PER_DAY) return
  for (const id of VILLAGER_IDS) faith.levels[id] = clamp(faith.levels[id] - 1)
}
