/**
 * Worship: a shrine, later a church, a priest and a weekly gathering.
 *
 * None of this is scripted. A villager who believes may choose to build a
 * shrine with the island's own wood and stone; once enough believe, a church.
 * Every few days believers who are in the Village gather at the church. Nobody
 * is made to build or attend, and none of it happens on an island where the
 * Creator has never acted.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import { OBEY_FAITH } from './commandments.ts'
import { record } from './log.ts'
import { feel, PRAY_FAITH } from './miracles.ts'
import { clockAt } from './time.ts'
import { isAvailable, type StructureKind, type WorldState } from './world.ts'

/** Believers needed before anyone can start a church. */
export const CHURCH_BELIEVERS = 3
export const GATHERING_EVERY_DAYS = 3
export const GATHERING_HOUR = 18
const GATHERING_FAITH = 2
/** The one who may lead the gatherings. */
const PRIEST: VillagerId = 'coco'

export type SacredKind = Extract<StructureKind, 'shrine' | 'church'>

export function isSacred(kind: StructureKind): kind is SacredKind {
  return kind === 'shrine' || kind === 'church'
}

/** Whether `id` believes firmly: enough to obey, build and attend. */
export function isBeliever(world: WorldState, id: VillagerId): boolean {
  return world.faith.lastActTick !== null && world.faith.levels[id] >= OBEY_FAITH
}

export function believers(world: WorldState): VillagerId[] {
  return VILLAGER_IDS.filter((id) => isBeliever(world, id))
}

export function hasBuilt(world: WorldState, kind: SacredKind): boolean {
  return world.structures.some((s) => s.kind === kind && s.complete)
}

/** Whether `id` may work on this sacred building now. */
export function mayBuildSacred(world: WorldState, id: VillagerId, kind: SacredKind): boolean {
  if (world.faith.lastActTick === null) return false
  const started = world.structures.some((s) => s.kind === kind)
  // Anyone with some faith may help once it is begun.
  if (started) return world.faith.levels[id] >= PRAY_FAITH
  if (!isBeliever(world, id)) return false
  if (kind === 'shrine') return true
  return hasBuilt(world, 'shrine') && believers(world).length >= CHURCH_BELIEVERS
}

/** Who leads the church, or null if there is no church or they do not believe. */
export function priest(world: WorldState): VillagerId | null {
  return hasBuilt(world, 'church') && isBeliever(world, PRIEST) ? PRIEST : null
}

/** Whether believers gather this evening. */
export function isGatheringDay(world: WorldState): boolean {
  return hasBuilt(world, 'church') && clockAt(world.tick).day % GATHERING_EVERY_DAYS === 0
}

/** At the gathering hour: whoever believes and is in the Village takes part. */
export function holdGathering(world: WorldState): void {
  if (!isGatheringDay(world)) return
  const present = believers(world).filter((id) => {
    const v = world.villagers[id]
    return isAvailable(v) && v.location === 'village'
  })
  if (present.length < 2) return
  for (const id of present) feel(world, id, GATHERING_FAITH)
  const leader = priest(world)
  record(
    world,
    { type: 'gathering', attendees: present, leader: present.find((id) => id === leader) ?? null },
    true,
  )
}
