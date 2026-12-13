/**
 * Buildings. Everything is built in the Village.
 *
 * Materials are paid when construction starts (from the builder's pockets first,
 * then the shared stockpile). After that, every villager who works on it adds
 * one hour of progress.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import { record } from './log.ts'
import type { PlaceId } from './places.ts'
import { clamp, type Structure, type StructureKind, type WorldState } from './world.ts'

export interface BuildCost {
  wood: number
  stone: number
  /** Hours of work to finish. */
  hours: number
}

export const BUILD_COSTS: Record<StructureKind, BuildCost> = {
  house: { wood: 30, stone: 15, hours: 48 },
  fire: { wood: 5, stone: 0, hours: 2 },
  shrine: { wood: 8, stone: 5, hours: 6 },
  church: { wood: 30, stone: 25, hours: 40 },
}

export const HOUSE_CAPACITY = 2

/** At most this many villagers can work on one building in the same hour. */
export const MAX_BUILDERS_PER_HOUR = 2

export const BUILD_PLACE: PlaceId = 'village'

/** Happiness for moving into a new home. */
const NEW_HOME_JOY = 10

export function unfinished(world: WorldState, kind: StructureKind): Structure | undefined {
  return world.structures.find((s) => s.kind === kind && !s.complete)
}

export function completeFire(world: WorldState): Structure | undefined {
  return world.structures.find((s) => s.kind === 'fire' && s.complete)
}

export function homeOf(world: WorldState, id: VillagerId): Structure | undefined {
  const homeId = world.villagers[id].homeId
  return homeId === null ? undefined : world.structures.find((s) => s.id === homeId)
}

/** Finish a structure. A new house takes in up to two homeless villagers, builders first. */
export function completeStructure(world: WorldState, structure: Structure): void {
  structure.complete = true
  if (structure.kind === 'house') {
    const homeless = VILLAGER_IDS.filter((id) => world.villagers[id].homeId === null)
    const ordered = [
      ...homeless.filter((id) => structure.builders.includes(id)),
      ...homeless.filter((id) => !structure.builders.includes(id)),
    ]
    for (const id of ordered.slice(0, HOUSE_CAPACITY)) {
      structure.residents.push(id)
      const v = world.villagers[id]
      v.homeId = structure.id
      v.needs.happiness = clamp(v.needs.happiness + NEW_HOME_JOY)
    }
  }
  record(
    world,
    {
      type: 'structure-completed',
      structure: structure.id,
      kind: structure.kind,
      builders: [...structure.builders],
      residents: [...structure.residents],
    },
    // A shrine or church exists only because of the Creator.
    structure.kind === 'shrine' || structure.kind === 'church',
  )
}
