/**
 * Inventions made at the workshop. Each one really changes island life,
 * through a small, testable rule change.
 */

import type { HarvestVerb } from './places.ts'
import type { WorldState } from './world.ts'

export const INVENTIONS = [
  {
    id: 'fishing-net',
    name: 'Fishing Net',
    description: 'Each hour of fishing catches one more fish.',
  },
  {
    id: 'wheelbarrow',
    name: 'Wheelbarrow',
    description: 'Chopping and mining bring in one more unit per hour.',
  },
  {
    id: 'clay-stove',
    name: 'Clay Stove',
    description: 'The village fire burns half as much wood.',
  },
] as const

export type InventionId = (typeof INVENTIONS)[number]['id']

/** Breakthroughs needed to finish one invention. */
export const BREAKTHROUGHS_NEEDED = 8

export function hasInvention(world: WorldState, id: InventionId): boolean {
  return world.milestones.inventions.some((i) => i.id === id)
}

/** The next invention not yet made, if any. */
export function nextInvention(world: WorldState): (typeof INVENTIONS)[number] | undefined {
  return INVENTIONS.find((i) => !hasInvention(world, i.id))
}

/** Extra units per hour of harvesting, thanks to inventions. */
export function harvestBonus(world: WorldState, verb: HarvestVerb): number {
  if (verb === 'fish' && hasInvention(world, 'fishing-net')) return 1
  if ((verb === 'chop' || verb === 'mine') && hasInvention(world, 'wheelbarrow')) return 1
  return 0
}
