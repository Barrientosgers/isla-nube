/**
 * Actions: the only way a brain can change the world.
 *
 * A brain (rules today, an AI model later) proposes an action. The engine:
 * 1. parses it (anything malformed becomes a rejection, never a crash),
 * 2. checks it against the world (right place? enough stock? enough goods?),
 * 3. applies it and records the result in the log.
 * A brain can never create resources: it can only ask, and the engine decides.
 */

import { isSacred, mayBuildSacred } from './worship.ts'
import { CAST, VILLAGER_IDS, type VillagerId } from './cast.ts'
import { isEventActive } from './events.ts'
import { BREAKTHROUGHS_NEEDED, harvestBonus, nextInvention } from './inventions.ts'
import { record } from './log.ts'
import { FOOD_PER_MEAL } from './needs.ts'
import {
  PLACES,
  PLACE_IDS,
  findSource,
  travelHours,
  type HarvestVerb,
  type PlaceId,
} from './places.ts'
import { RESOURCE_KINDS, emptyInventory, type Inventory, type ResourceKind } from './resources.ts'
import { chance, nextFloat, pick } from './rng.ts'
import {
  BUILD_COSTS,
  BUILD_PLACE,
  MAX_BUILDERS_PER_HOUR,
  completeStructure,
  unfinished,
} from './structures.ts'
import { HOURS_PER_DAY, type Clock } from './time.ts'
import {
  adjustRelationship,
  clamp,
  isAvailable,
  newId,
  type StructureKind,
  type VillagerState,
  type WorldState,
} from './world.ts'

export type Offer = Partial<Inventory>

export type Action =
  | { type: 'idle' }
  | { type: 'move'; to: PlaceId }
  | { type: 'gather'; resource?: ResourceKind }
  | { type: 'fish' }
  | { type: 'chop' }
  | { type: 'mine' }
  | { type: 'build'; kind: StructureKind }
  | { type: 'eat' }
  | { type: 'sleep' }
  | { type: 'talk'; with: VillagerId }
  | { type: 'deposit'; resource: ResourceKind; amount: number }
  | { type: 'take'; resource: ResourceKind; amount: number }
  | { type: 'trade'; with: VillagerId; give: Offer; get: Offer }
  | { type: 'perform' }
  | { type: 'explore' }
  | { type: 'invent' }

export type ActionType = Action['type']

export type RejectReason =
  | 'invalid'
  | 'already-there'
  | 'wrong-place'
  | 'nothing-here'
  | 'depleted'
  | 'storm'
  | 'missing-materials'
  | 'already-built'
  | 'not-hungry'
  | 'no-food'
  | 'target-unavailable'
  | 'insufficient'
  | 'declined'
  | 'too-tired'
  | 'no-faith'
  | 'crowded'

/** Decides whether `to` accepts a trade proposed by `from`. */
export type TradeJudge = (
  world: WorldState,
  from: VillagerId,
  to: VillagerId,
  give: Offer,
  get: Offer,
) => boolean

export interface TickContext {
  clock: Clock
  /** Villagers sleeping (or collapsed) this hour. */
  asleep: Set<VillagerId>
  acceptTrade: TradeJudge
}

// ---------------------------------------------------------------------------
// Parsing: turn untrusted input into a clean Action (or null).
// ---------------------------------------------------------------------------

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value)

const isPositiveInt = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0

function parseOffer(input: unknown): Offer | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null
  const offer: Offer = {}
  for (const [key, value] of Object.entries(input)) {
    if (!isOneOf(RESOURCE_KINDS, key)) return null
    if (value === 0) continue
    if (!isPositiveInt(value)) return null
    offer[key] = value
  }
  return offer
}

/**
 * Validate the shape of a proposed action. Returns a fresh, clean copy (no
 * extra fields), or null if it is malformed. This is the trust boundary.
 */
export function parseAction(input: unknown): Action | null {
  if (typeof input !== 'object' || input === null) return null
  const a = input as Record<string, unknown>
  switch (a.type) {
    case 'idle':
    case 'fish':
    case 'chop':
    case 'mine':
    case 'eat':
    case 'sleep':
    case 'perform':
    case 'explore':
    case 'invent':
      return { type: a.type }
    case 'gather':
      if (a.resource === undefined) return { type: 'gather' }
      return isOneOf(RESOURCE_KINDS, a.resource) ? { type: 'gather', resource: a.resource } : null
    case 'move':
      return isOneOf(PLACE_IDS, a.to) ? { type: 'move', to: a.to } : null
    case 'build':
      return isOneOf(Object.keys(BUILD_COSTS) as StructureKind[], a.kind)
        ? { type: 'build', kind: a.kind }
        : null
    case 'talk':
      return isOneOf(VILLAGER_IDS, a.with) ? { type: 'talk', with: a.with } : null
    case 'deposit':
    case 'take':
      return isOneOf(RESOURCE_KINDS, a.resource) && isPositiveInt(a.amount)
        ? { type: a.type, resource: a.resource, amount: a.amount }
        : null
    case 'trade': {
      if (!isOneOf(VILLAGER_IDS, a.with)) return null
      const give = parseOffer(a.give)
      const get = parseOffer(a.get)
      if (!give || !get) return null
      if (Object.keys(give).length === 0 && Object.keys(get).length === 0) return null
      return { type: 'trade', with: a.with, give, get }
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// Trade judgment (the default, rule-based answer to a trade offer).
// ---------------------------------------------------------------------------

/** How much a resource is worth to a villager right now. */
export function valueTo(v: VillagerState, resource: ResourceKind): number {
  const base: Record<ResourceKind, number> = { food: 2, wood: 1, stone: 2, shells: 1 }
  const hungry = resource === 'food' && v.needs.food < 40
  return base[resource] * (hungry ? 2 : 1)
}

export function offerValue(v: VillagerState, offer: Offer): number {
  let total = 0
  for (const r of RESOURCE_KINDS) total += (offer[r] ?? 0) * valueTo(v, r)
  return total
}

/**
 * Accept if what I receive is worth at least what I give, with a discount for
 * generous villagers and friends (and a markup for grudges).
 */
export const defaultAcceptTrade: TradeJudge = (world, from, to, give, get) => {
  return fairTrade(world.villagers[to], give, get, world.relationships[to][from] ?? 0)
}

/** Whether `target` finds a trade fair, given how much they like who offers it. */
export function fairTrade(target: VillagerState, give: Offer, get: Offer, liking: number): boolean {
  const kindness = 1 - 0.3 * CAST[target.id].traits.generous - liking / 400
  return offerValue(target, give) >= offerValue(target, get) * kindness
}

// ---------------------------------------------------------------------------
// Resolving actions.
// ---------------------------------------------------------------------------

function reject(world: WorldState, v: VillagerState, action: Action, reason: RejectReason) {
  record(world, { type: 'rejected', villager: v.id, action, reason })
}

export function hasGoods(inventory: Inventory, offer: Offer): boolean {
  return RESOURCE_KINDS.every((r) => inventory[r] >= (offer[r] ?? 0))
}

export function moveGoods(from: Inventory, to: Inventory, offer: Offer): void {
  for (const r of RESOURCE_KINDS) {
    const n = offer[r] ?? 0
    from[r] -= n
    to[r] += n
  }
}

/** Others who can be talked to, traded with, or perform for, right here. */
function companions(world: WorldState, v: VillagerState): VillagerState[] {
  return VILLAGER_IDS.map((id) => world.villagers[id]).filter(
    (o) => o.id !== v.id && isAvailable(o) && o.location === v.location,
  )
}

export type HarvestAction = Extract<Action, { type: HarvestVerb }>

/** An hour of gathering, fishing, chopping or mining: what was gained, or why not. */
export function harvest(
  world: WorldState,
  place: PlaceId,
  action: HarvestAction,
  inventory: Inventory,
): Partial<Inventory> | RejectReason {
  if (isEventActive(world, 'storm')) return 'storm'
  const resource = action.type === 'gather' ? action.resource : undefined
  const source = findSource(place, action.type, resource)
  if (!source) return 'nothing-here'
  const stock = world.places[place].stock
  const available = stock[source.resource] ?? 0
  const amount = Math.min(available, source.perHour + harvestBonus(world, action.type))
  if (amount <= 0) return 'depleted'
  stock[source.resource] = available - amount
  inventory[source.resource] += amount
  return { [source.resource]: amount }
}

/** One meal, from the pocket or else the Village stockpile. Null if eaten. */
export function eat(
  world: WorldState,
  body: Pick<VillagerState, 'location' | 'needs' | 'inventory'>,
): RejectReason | null {
  if (body.needs.food >= 95) return 'not-hungry'
  const fromStockpile = body.inventory.food === 0
  if (fromStockpile && (body.location !== 'village' || world.stockpile.food === 0)) return 'no-food'
  if (fromStockpile) world.stockpile.food -= 1
  else body.inventory.food -= 1
  body.needs.food = clamp(body.needs.food + FOOD_PER_MEAL)
  return null
}

/** Apply one proposed (already parsed) action for an available villager. */
export function resolveAction(
  world: WorldState,
  v: VillagerState,
  action: Action,
  ctx: TickContext,
): void {
  const storm = isEventActive(world, 'storm')
  switch (action.type) {
    case 'idle':
      return

    case 'sleep':
      ctx.asleep.add(v.id)
      record(world, { type: 'action', villager: v.id, action })
      return

    case 'move': {
      if (action.to === v.location) return reject(world, v, action, 'already-there')
      const hours = travelHours(v.location, action.to)
      v.travel = { to: action.to, hoursLeft: hours }
      record(world, { type: 'action', villager: v.id, action })
      return
    }

    case 'gather':
    case 'fish':
    case 'chop':
    case 'mine': {
      const gained = harvest(world, v.location, action, v.inventory)
      if (typeof gained === 'string') return reject(world, v, action, gained)
      record(world, { type: 'action', villager: v.id, action, gained })
      return
    }

    case 'build': {
      if (v.location !== BUILD_PLACE) return reject(world, v, action, 'wrong-place')
      if (storm) return reject(world, v, action, 'storm')
      const sacred = isSacred(action.kind)
      if (isSacred(action.kind) && !mayBuildSacred(world, v.id, action.kind))
        return reject(world, v, action, 'no-faith')
      const cost = BUILD_COSTS[action.kind]
      let site = unfinished(world, action.kind)
      if (!site) {
        // Only houses are built more than once.
        if (action.kind !== 'house' && world.structures.some((s) => s.kind === action.kind)) {
          return reject(world, v, action, 'already-built')
        }
        const spent = payFromPocketsThenStockpile(world, v, { wood: cost.wood, stone: cost.stone })
        if (!spent) return reject(world, v, action, 'missing-materials')
        site = {
          id: newId(world, 's'),
          kind: action.kind,
          place: BUILD_PLACE,
          progress: 0,
          complete: false,
          builders: [],
          residents: [],
          lastWorkTick: -1,
          workersThisHour: 0,
        }
        world.structures.push(site)
        record(
          world,
          { type: 'structure-started', structure: site.id, kind: action.kind, by: v.id },
          sacred,
        )
      }
      if (site.lastWorkTick !== world.tick) {
        site.lastWorkTick = world.tick
        site.workersThisHour = 0
      }
      if (site.workersThisHour >= MAX_BUILDERS_PER_HOUR) {
        return reject(world, v, action, 'crowded')
      }
      site.workersThisHour += 1
      site.progress += 1
      if (!site.builders.includes(v.id)) site.builders.push(v.id)
      record(world, { type: 'action', villager: v.id, action }, sacred)
      if (site.progress >= cost.hours) completeStructure(world, site)
      return
    }

    case 'eat': {
      const problem = eat(world, v)
      if (problem) return reject(world, v, action, problem)
      record(world, { type: 'action', villager: v.id, action, spent: { food: 1 } })
      return
    }

    case 'talk': {
      const other = companions(world, v).find((o) => o.id === action.with)
      if (!other) return reject(world, v, action, 'target-unavailable')
      adjustRelationship(world, v.id, other.id, 2)
      adjustRelationship(world, other.id, v.id, 2)
      v.needs.happiness = clamp(v.needs.happiness + 1)
      other.needs.happiness = clamp(other.needs.happiness + 1)
      record(world, { type: 'action', villager: v.id, action })
      return
    }

    case 'deposit':
    case 'take': {
      if (v.location !== 'village') return reject(world, v, action, 'wrong-place')
      const offer = { [action.resource]: action.amount }
      const [from, to] =
        action.type === 'deposit' ? [v.inventory, world.stockpile] : [world.stockpile, v.inventory]
      if (!hasGoods(from, offer)) return reject(world, v, action, 'insufficient')
      moveGoods(from, to, offer)
      record(world, { type: 'action', villager: v.id, action })
      return
    }

    case 'trade': {
      const other = companions(world, v).find((o) => o.id === action.with)
      if (!other) return reject(world, v, action, 'target-unavailable')
      if (!hasGoods(v.inventory, action.give) || !hasGoods(other.inventory, action.get)) {
        return reject(world, v, action, 'insufficient')
      }
      if (!ctx.acceptTrade(world, v.id, other.id, action.give, action.get)) {
        adjustRelationship(world, v.id, other.id, -1)
        return reject(world, v, action, 'declined')
      }
      moveGoods(v.inventory, other.inventory, action.give)
      moveGoods(other.inventory, v.inventory, action.get)
      adjustRelationship(world, v.id, other.id, 3)
      adjustRelationship(world, other.id, v.id, 3)
      record(world, {
        type: 'trade',
        from: v.id,
        to: other.id,
        give: action.give,
        get: action.get,
      })
      return
    }

    case 'perform': {
      const audience = companions(world, v).filter((o) => !ctx.asleep.has(o.id))
      v.needs.happiness = clamp(v.needs.happiness + 2)
      for (const o of audience) {
        o.needs.happiness = clamp(o.needs.happiness + 2)
        adjustRelationship(world, o.id, v.id, 1)
      }
      v.stats.bestAudience = Math.max(v.stats.bestAudience, audience.length)
      const festival =
        v.location === 'village' && audience.length >= FESTIVAL_AUDIENCE && !recentFestival(world)
      if (festival) {
        world.milestones.festivals.push({ tick: world.tick, by: v.id, audience: audience.length })
        for (const o of [v, ...audience]) o.needs.happiness = clamp(o.needs.happiness + 15)
      }
      record(world, {
        type: 'performance',
        by: v.id,
        audience: audience.map((o) => o.id),
        festival,
      })
      return
    }

    case 'explore':
      return explore(world, v, action, storm)

    case 'invent':
      return invent(world, v, action)
  }
}

/** Audience needed (besides the performer) for a performance to become a festival. */
export const FESTIVAL_AUDIENCE = 4
/** A festival is special: at most one per this many days. */
export const FESTIVAL_COOLDOWN_DAYS = 7

/** True if the last festival was less than FESTIVAL_COOLDOWN_DAYS ago. */
export function recentFestival(world: WorldState): boolean {
  const last = world.milestones.festivals.at(-1)
  return last !== undefined && world.tick - last.tick < FESTIVAL_COOLDOWN_DAYS * HOURS_PER_DAY
}

/** Pay a cost from the villager's pockets first, then the stockpile. False if short. */
function payFromPocketsThenStockpile(world: WorldState, v: VillagerState, cost: Offer): boolean {
  for (const r of RESOURCE_KINDS) {
    if (v.inventory[r] + world.stockpile[r] < (cost[r] ?? 0)) return false
  }
  for (const r of RESOURCE_KINDS) {
    const need = cost[r] ?? 0
    const fromPocket = Math.min(need, v.inventory[r])
    v.inventory[r] -= fromPocket
    world.stockpile[r] -= need - fromPocket
  }
  return true
}

/** Hours of climbing needed to learn the route before the summit is possible. */
export const SUMMIT_MIN_CLIMB = 30
/** Chance per hour of reaching the summit, once the route is known. */
export const SUMMIT_CHANCE = 0.02
/** Chance per hour of finding something while exploring elsewhere. */
export const FIND_CHANCE = 0.15
export const EXPLORE_ENERGY_COST = 2

function explore(world: WorldState, v: VillagerState, action: Action, storm: boolean): void {
  if (storm) return reject(world, v, action, 'storm')
  if (v.needs.energy < 20) return reject(world, v, action, 'too-tired')
  v.needs.energy = clamp(v.needs.energy - EXPLORE_ENERGY_COST)
  record(world, { type: 'action', villager: v.id, action })

  if (v.location === 'pico-nube') {
    if (world.milestones.summitReachedBy.includes(v.id)) {
      v.needs.happiness = clamp(v.needs.happiness + 2)
      return
    }
    v.stats.climbHours += 1
    const odds = SUMMIT_CHANCE * (isEventActive(world, 'glowing-stones') ? 2 : 1)
    if (v.stats.climbHours > SUMMIT_MIN_CLIMB && chance(world.rng, odds)) {
      world.milestones.summitReachedBy.push(v.id)
      v.needs.happiness = clamp(v.needs.happiness + 30)
      record(world, { type: 'summit-reached', villager: v.id })
    }
    return
  }

  const stock = world.places[v.location].stock
  const findable = PLACES[v.location].sources.filter((s) => (stock[s.resource] ?? 0) > 0)
  if (findable.length > 0 && chance(world.rng, FIND_CHANCE)) {
    const { resource } = pick(world.rng, findable)
    stock[resource] = (stock[resource] ?? 0) - 1
    v.inventory[resource] += 1
    record(world, { type: 'found', villager: v.id, resource, amount: 1 })
  }
}

export const INVENT_COST: Offer = { wood: 1, stone: 1 }
export const EXPLOSION_CHANCE = 0.1
export const BREAKTHROUGH_CHANCE = 0.25

function invent(world: WorldState, v: VillagerState, action: Action): void {
  if (v.location !== 'workshop') return reject(world, v, action, 'wrong-place')
  if (!hasGoods(v.inventory, INVENT_COST)) return reject(world, v, action, 'missing-materials')
  moveGoods(v.inventory, emptyInventory(), INVENT_COST)
  record(world, { type: 'action', villager: v.id, action, spent: { ...INVENT_COST } })

  const roll = nextFloat(world.rng)
  if (roll < EXPLOSION_CHANCE) {
    v.needs.happiness = clamp(v.needs.happiness - 5)
    record(world, { type: 'explosion', by: v.id })
    return
  }
  const next = nextInvention(world)
  if (!next || roll >= EXPLOSION_CHANCE + BREAKTHROUGH_CHANCE) return
  world.milestones.inventionProgress += 1
  if (world.milestones.inventionProgress >= BREAKTHROUGHS_NEEDED) {
    world.milestones.inventionProgress = 0
    world.milestones.inventions.push({ id: next.id, by: v.id, tick: world.tick })
    v.needs.happiness = clamp(v.needs.happiness + 20)
    record(world, { type: 'invention', by: v.id, invention: next.id })
  }
}
