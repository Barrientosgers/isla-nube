/**
 * Secret-goal progress, 0 to 100, computed from world state (never stored,
 * so it can't drift). The inspector and the newspaper will show these.
 */

import { CAST, VILLAGER_IDS, type VillagerId } from './cast.ts'
import { INVENTIONS } from './inventions.ts'
import { BUILD_COSTS } from './structures.ts'
import type { WorldState } from './world.ts'

/** Days in a row without hunger that fully satisfy Mei. */
export const NO_HUNGER_DAYS_GOAL = 14

const pct = (value: number, cap = 100) => Math.round(Math.min(cap, Math.max(0, value)))

export function goalProgress(world: WorldState, id: VillagerId): number {
  const m = world.milestones
  const v = world.villagers[id]
  switch (CAST[id].secretGoal.kind) {
    case 'build-first-house': {
      const mine = world.structures.filter((s) => s.kind === 'house' && s.builders.includes(id))
      if (mine.some((s) => s.complete)) return 100
      const best = Math.max(0, ...mine.map((s) => s.progress))
      return pct((best / BUILD_COSTS.house.hours) * 100, 99)
    }
    case 'reach-summit':
      if (m.summitReachedBy.includes(id)) return 100
      return pct(v.stats.climbHours * 3, 90)
    case 'become-richest': {
      const others = VILLAGER_IDS.filter((o) => o !== id).map(
        (o) => world.villagers[o].inventory.shells,
      )
      const mine = v.inventory.shells
      const top = Math.max(...others)
      if (mine > 0 && mine > top) return 100
      return pct((mine / Math.max(1, top)) * 100, 99)
    }
    case 'no-one-hungry':
      return pct((m.noHungerStreak / NO_HUNGER_DAYS_GOAL) * 100)
    case 'hold-festival':
      if (m.festivals.some((f) => f.by === id)) return 100
      return pct((v.stats.bestAudience / 5) * 100, 90)
    case 'change-island-life':
      if (m.inventions.some((i) => i.by === id)) return 100
      return pct((m.inventionProgress / 5) * 100, 90)
  }
}

export function allGoalProgress(world: WorldState): Record<VillagerId, number> {
  const out = {} as Record<VillagerId, number>
  for (const id of VILLAGER_IDS) out[id] = goalProgress(world, id)
  return out
}

/** How many inventions are still waiting to be invented. */
export function inventionsLeft(world: WorldState): number {
  return INVENTIONS.length - world.milestones.inventions.length
}
