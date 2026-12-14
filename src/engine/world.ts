/**
 * World state: everything that changes, in one plain-JSON object.
 *
 * Rules for this file:
 * - No classes, Maps, Sets, Dates or undefined values: the state must survive
 *   JSON.stringify -> JSON.parse unchanged (a test checks this). That makes
 *   saves (Phase 3) and replays (Phase 10) straightforward.
 * - The RNG state lives inside the world, so randomness resumes exactly after a load.
 * - Static facts (place names, the cast's traits) stay in code, not in the state.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import type { InventionId } from './inventions.ts'
import { emptyLanguage, type Language } from './language.ts'
import type { LogEntry } from './log.ts'
import { emptyMinds, type Minds } from './minds.ts'
import { emptyFaith, type Faith } from './miracles.ts'
import { PLACES, PLACE_IDS, type PlaceId } from './places.ts'
import { emptyTranslator, type Translator } from './translator.ts'
import { emptyInventory, type Inventory, type ResourceKind } from './resources.ts'
import { randInt, seedRng, type RngState } from './rng.ts'
import { START_HOUR } from './time.ts'
import type { Visitor } from './visitor.ts'
import type { Revelation } from './reveal.ts'

/** Bump when the shape of WorldState changes, so old saves can be migrated. */
export const WORLD_VERSION = 6

/** All needs run from 0 (desperate) to 100 (fully satisfied). */
export interface Needs {
  food: number
  warmth: number
  happiness: number
  energy: number
}

export interface Travel {
  to: PlaceId
  hoursLeft: number
}

export interface VillagerState {
  id: VillagerId
  location: PlaceId
  /** Set while walking; `location` is where they left from. */
  travel: Travel | null
  needs: Needs
  inventory: Inventory
  /** Hours left before a collapsed villager can act again (0 = fine). */
  collapsedHours: number
  /** The house they sleep in, if any. */
  homeId: string | null
  /** Running counters used for secret-goal progress. */
  stats: VillagerStats
}

export interface VillagerStats {
  /** Hours spent climbing Pico Nube. */
  climbHours: number
  /** Largest audience at one of their performances. */
  bestAudience: number
}

/** Island-wide achievements, kept as data so goals and the newspaper can read them. */
export interface Milestones {
  /** Everyone who has reached the summit of Pico Nube, in order. */
  summitReachedBy: VillagerId[]
  inventions: { id: InventionId; by: VillagerId; tick: number }[]
  /** Breakthroughs made toward the next invention. */
  inventionProgress: number
  festivals: { tick: number; by: VillagerId; audience: number }[]
  /** Consecutive days in which no one was hungry (food below 20). */
  noHungerStreak: number
  /** Whether anyone has been hungry so far today. */
  hungryToday: boolean
}

export type StructureKind = 'house' | 'fire' | 'shrine' | 'church'

export interface Structure {
  id: string
  kind: StructureKind
  place: PlaceId
  /** Hours of work done so far. */
  progress: number
  complete: boolean
  builders: VillagerId[]
  residents: VillagerId[]
  /** Tick of the last hour of work, and how many worked on it then. */
  lastWorkTick: number
  workersThisHour: number
}

export type EventKind = 'storm' | 'drought' | 'glowing-stones' | 'stranger'

export interface ActiveEvent {
  kind: EventKind
  startedTick: number
  endsTick: number
  /** Set when the owner started it, not chance. */
  owner?: true
}

export interface PlaceState {
  /** Current stock of each resource found here. */
  stock: Partial<Record<ResourceKind, number>>
}

/** How much `from` likes `to`, from -100 (grudge) to 100 (best friends). */
export type Relationships = Record<VillagerId, Partial<Record<VillagerId, number>>>

export interface WorldState {
  version: number
  seed: number
  /** Hours since midnight before day 1. See time.ts for derived day/season. */
  tick: number
  rng: RngState
  villagers: Record<VillagerId, VillagerState>
  places: Record<PlaceId, PlaceState>
  /** The shared village stockpile anyone can add to or take from. */
  stockpile: Inventory
  structures: Structure[]
  relationships: Relationships
  /** Plans and diaries of AI villagers (empty for villagers on RuleBrain). */
  minds: Minds
  /** How much each villager believes in the Creator. */
  faith: Faith
  /** The owner living undercover, or null when nobody has joined. */
  visitor: Visitor | null
  /** Set once the owner has told the island who they are. Never cleared. */
  revelation: Revelation | null
  /** The island's own words, and whether they are spoken. */
  language: Language
  /** What the Translator has heard. */
  translator: Translator
  activeEvents: ActiveEvent[]
  /** Whether the village fire burned this hour. */
  fireLit: boolean
  milestones: Milestones
  log: LogEntry[]
  /** Counter for generating ids like "s1", "s2". */
  nextId: number
}

/** A fresh island: everyone wakes up in the Village clearing at dawn on day 1. */
export function createWorld(seed: number): WorldState {
  if (!Number.isInteger(seed)) throw new RangeError(`createWorld: seed must be an integer`)
  const normalizedSeed = seed >>> 0
  const rng = seedRng(normalizedSeed)

  const villagers = {} as Record<VillagerId, VillagerState>
  const relationships = {} as Relationships
  for (const id of VILLAGER_IDS) {
    villagers[id] = {
      id,
      location: 'village',
      travel: null,
      // Everyone wakes up a little different.
      needs: {
        food: 60 + randInt(rng, -10, 10),
        warmth: 80 + randInt(rng, -5, 5),
        happiness: 55 + randInt(rng, -10, 10),
        energy: 90 + randInt(rng, -5, 5),
      },
      inventory: emptyInventory(),
      collapsedHours: 0,
      homeId: null,
      stats: { climbHours: 0, bestAudience: 0 },
    }
    // No memories, so no feelings about anyone yet.
    relationships[id] = {}
    for (const other of VILLAGER_IDS) if (other !== id) relationships[id][other] = 0
  }

  const places = {} as Record<PlaceId, PlaceState>
  for (const id of PLACE_IDS) {
    const stock: PlaceState['stock'] = {}
    for (const source of PLACES[id].sources) stock[source.resource] = source.initial
    places[id] = { stock }
  }

  return {
    version: WORLD_VERSION,
    seed: normalizedSeed,
    tick: START_HOUR,
    rng,
    villagers,
    places,
    stockpile: emptyInventory(),
    structures: [],
    relationships,
    minds: emptyMinds(),
    faith: emptyFaith(),
    visitor: null,
    revelation: null,
    language: emptyLanguage(),
    translator: emptyTranslator(),
    activeEvents: [],
    fireLit: false,
    milestones: {
      summitReachedBy: [],
      inventions: [],
      inventionProgress: 0,
      festivals: [],
      noHungerStreak: 0,
      hungryToday: false,
    },
    log: [{ tick: START_HOUR, type: 'world-created', seed: normalizedSeed }],
    nextId: 1,
  }
}

/** A villager who can act this hour: not walking and not collapsed. */
export function isAvailable(v: VillagerState): boolean {
  return v.travel === null && v.collapsedHours === 0
}

export function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value))
}

/** Change how `from` feels about `to`, kept within -100..100. */
export function adjustRelationship(
  world: WorldState,
  from: VillagerId,
  to: VillagerId,
  delta: number,
): void {
  if (from === to) return
  world.relationships[from][to] = clamp((world.relationships[from][to] ?? 0) + delta, -100, 100)
}

/** Next unique id with a prefix, e.g. "s1". */
export function newId(world: WorldState, prefix: string): string {
  return `${prefix}${world.nextId++}`
}
