/**
 * The Brain interface: one shape for every kind of villager mind.
 *
 *   RuleBrain    (default, free, instant)   - src/brains/rule-brain.ts
 *   OllamaBrain  (local AI model, Phase 5)  - later
 *   CloudBrain   (optional, off by default) - later
 *
 * A brain receives an Observation (what this villager can know right now) and
 * returns a Decision: one proposed action plus a short thought explaining it.
 * The engine still validates the action; a brain can only propose.
 */

import {
  CAST,
  VILLAGER_IDS,
  activePlan,
  obeyedCommandment,
  isBeliever,
  isGatheringDay,
  mayBuildSacred,
  type CommandKind,
  clockAt,
  goalProgress,
  inventionsLeft,
  isAvailable,
  isSheltered,
  recentFestival,
  unfinished,
  PLACE_IDS,
  type Action,
  type CastMember,
  type Clock,
  type EventKind,
  type Inventory,
  type Needs,
  type PlaceId,
  type Plan,
  type ResourceKind,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'

export interface Decision {
  action: Action
  /** A short, human-readable reason. Shown in the thought inspector later. */
  thought: string
}

export interface Brain {
  readonly kind: 'rule' | 'ollama' | 'cloud'
  /** May be async: an AI model can take seconds to answer. */
  decide(obs: Observation): Decision | Promise<Decision>
}

/** A brain that answers immediately (needed for fast-forward catch-up). */
export interface SyncBrain extends Brain {
  decide(obs: Observation): Decision
}

export interface Companion {
  id: VillagerId
  /** Visible hunger: you can tell when a neighbor is starving. */
  food: number
  /** What they carry (baskets are visible). */
  inventory: Inventory
  /** How I feel about them. */
  liking: number
}

/** Everything one villager can know at this moment. */
export interface Observation {
  /** The Creator's commandment this villager is following, if any. */
  commandment: CommandKind | null
  /** What faith moves this villager to do. All false on an untouched island. */
  devotion: {
    believer: boolean
    /** The sacred building they may work on now, if any. */
    build: 'shrine' | 'church' | null
    /** That building has been started. */
    started: boolean
    gatheringDay: boolean
  }
  seed: number
  clock: Clock
  self: {
    id: VillagerId
    cast: CastMember
    needs: Needs
    inventory: Inventory
    location: PlaceId
    hasHome: boolean
    sheltered: boolean
    goalProgress: number
    reachedSummit: boolean
  }
  /** Others who are available at the same place. */
  companions: Companion[]
  /** Where everyone else is (small island: you can see who's around). */
  whereabouts: Record<VillagerId, PlaceId | 'traveling'>
  /** Resource stock everywhere (villagers know their island). */
  stocks: Record<PlaceId, Partial<Record<ResourceKind, number>>>
  village: {
    stockpile: Inventory
    houses: number
    homeless: number
    houseInProgress: boolean
    fire: 'none' | 'building' | 'built'
    fireLit: boolean
  }
  events: EventKind[]
  /** True if no festival happened recently (festivals are special). */
  festivalPossible: boolean
  inventionsLeft: number
  /** Today's plan from the morning (AI villagers only), or null. */
  plan: Plan | null
}

function devotionOf(world: WorldState, id: VillagerId): Observation['devotion'] {
  const open = (['shrine', 'church'] as const).find(
    (kind) =>
      !world.structures.some((s) => s.kind === kind && s.complete) &&
      mayBuildSacred(world, id, kind),
  )
  return {
    believer: isBeliever(world, id),
    build: open ?? null,
    started: open !== undefined && world.structures.some((s) => s.kind === open),
    gatheringDay: isGatheringDay(world),
  }
}

export function observe(world: WorldState, id: VillagerId): Observation {
  const v = world.villagers[id]
  const companions: Companion[] = VILLAGER_IDS.filter(
    (o) =>
      o !== id && isAvailable(world.villagers[o]) && world.villagers[o].location === v.location,
  ).map((o) => ({
    id: o,
    food: world.villagers[o].needs.food,
    inventory: { ...world.villagers[o].inventory },
    liking: world.relationships[id][o] ?? 0,
  }))

  const whereabouts = {} as Observation['whereabouts']
  for (const o of VILLAGER_IDS) {
    const other = world.villagers[o]
    whereabouts[o] = other.travel ? 'traveling' : other.location
  }

  const stocks = {} as Observation['stocks']
  for (const p of PLACE_IDS) stocks[p] = { ...world.places[p].stock }

  const fires = world.structures.filter((s) => s.kind === 'fire')

  return {
    seed: world.seed,
    clock: clockAt(world.tick),
    self: {
      id,
      cast: CAST[id],
      needs: { ...v.needs },
      inventory: { ...v.inventory },
      location: v.location,
      hasHome: v.homeId !== null,
      sheltered: isSheltered(world, v),
      goalProgress: goalProgress(world, id),
      reachedSummit: world.milestones.summitReachedBy.includes(id),
    },
    companions,
    whereabouts,
    stocks,
    village: {
      stockpile: { ...world.stockpile },
      houses: world.structures.filter((s) => s.kind === 'house' && s.complete).length,
      homeless: VILLAGER_IDS.filter((o) => world.villagers[o].homeId === null).length,
      houseInProgress: unfinished(world, 'house') !== undefined,
      fire: fires.length === 0 ? 'none' : fires[0].complete ? 'built' : 'building',
      fireLit: world.fireLit,
    },
    events: world.activeEvents.map((e) => e.kind),
    festivalPossible: !recentFestival(world),
    inventionsLeft: inventionsLeft(world),
    plan: activePlan(world, id),
    commandment: obeyedCommandment(world, id),
    devotion: devotionOf(world, id),
  }
}
