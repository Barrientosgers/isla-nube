/**
 * The island map: eight places as points on a 100 x 100 grid.
 *
 * Travel time between two places comes from their distance, so the map is easy
 * to draw (Phase 2) and easy to describe to an AI ("the river is 2 hours away").
 * Static facts live here in code; only the changing amounts live in world state.
 */

import type { ResourceKind } from './resources.ts'
import type { Season } from './time.ts'

export const PLACE_IDS = [
  'village',
  'forest',
  'river',
  'berry-fields',
  'quarry',
  'shipwreck',
  'workshop',
  'pico-nube',
] as const

export type PlaceId = (typeof PLACE_IDS)[number]

/** How a resource is harvested at a place. */
export type HarvestVerb = 'gather' | 'fish' | 'chop' | 'mine'

export interface ResourceSource {
  resource: ResourceKind
  verb: HarvestVerb
  /** Units one villager harvests in one hour. */
  perHour: number
  /** Stock at the start of the world. */
  initial: number
  /** Stock never regrows past this. */
  max: number
  /** Units that regrow each day, by season. */
  regrowPerDay: Record<Season, number>
}

export interface PlaceDef {
  id: PlaceId
  name: string
  description: string
  x: number
  y: number
  sources: ResourceSource[]
}

const flat = (n: number): Record<Season, number> => ({
  spring: n,
  summer: n,
  autumn: n,
  winter: n,
})

export const PLACES: Record<PlaceId, PlaceDef> = {
  village: {
    id: 'village',
    name: 'the Village',
    description: 'A sheltered clearing in the middle of the island, where everyone woke up.',
    x: 50,
    y: 55,
    sources: [],
  },
  forest: {
    id: 'forest',
    name: 'Whispering Forest',
    description: 'Tall trees that rustle even without wind. Good timber and a few mushrooms.',
    x: 26,
    y: 40,
    sources: [
      {
        resource: 'wood',
        verb: 'chop',
        perHour: 2,
        initial: 60,
        max: 80,
        regrowPerDay: { spring: 4, summer: 4, autumn: 3, winter: 1 },
      },
      {
        resource: 'food',
        verb: 'gather',
        perHour: 1,
        initial: 10,
        max: 15,
        regrowPerDay: { spring: 2, summer: 2, autumn: 3, winter: 0 },
      },
    ],
  },
  river: {
    id: 'river',
    name: 'Crystal River',
    description: 'Clear, cold water full of silver fish.',
    x: 36,
    y: 70,
    sources: [
      {
        resource: 'food',
        verb: 'fish',
        perHour: 2,
        initial: 30,
        max: 40,
        regrowPerDay: { spring: 5, summer: 6, autumn: 4, winter: 2 },
      },
    ],
  },
  'berry-fields': {
    id: 'berry-fields',
    name: 'Berry Fields',
    description: 'Sunny slopes covered in berry bushes. Bare in winter.',
    x: 66,
    y: 70,
    sources: [
      {
        resource: 'food',
        verb: 'gather',
        perHour: 3,
        initial: 40,
        max: 60,
        regrowPerDay: { spring: 7, summer: 10, autumn: 5, winter: 0 },
      },
    ],
  },
  quarry: {
    id: 'quarry',
    name: 'the Quarry',
    description: 'A grey cliff of good building stone.',
    x: 74,
    y: 38,
    sources: [
      {
        resource: 'stone',
        verb: 'mine',
        perHour: 1,
        initial: 100,
        max: 100,
        regrowPerDay: flat(1),
      },
    ],
  },
  shipwreck: {
    id: 'shipwreck',
    name: 'the Old Shipwreck',
    description: 'A broken ship on the beach. The tide brings shells; the hull has old planks.',
    x: 18,
    y: 82,
    sources: [
      {
        resource: 'shells',
        verb: 'gather',
        perHour: 1,
        initial: 25,
        max: 40,
        regrowPerDay: flat(1),
      },
      {
        resource: 'wood',
        verb: 'chop',
        perHour: 1,
        initial: 15,
        max: 15,
        regrowPerDay: flat(0),
      },
    ],
  },
  workshop: {
    id: 'workshop',
    name: "Gizmo's Workshop",
    description: 'A lean-to full of odd parts, close to the Village.',
    x: 58,
    y: 47,
    sources: [],
  },
  'pico-nube': {
    id: 'pico-nube',
    name: 'Pico Nube',
    description: 'A steep mountain. Something glows at the summit.',
    x: 50,
    y: 14,
    sources: [],
  },
}

/** Map units walked per hour. */
const WALK_SPEED = 12

/** Whole hours to walk from one place to another (0 if it is the same place). */
export function travelHours(from: PlaceId, to: PlaceId): number {
  if (from === to) return 0
  const a = PLACES[from]
  const b = PLACES[to]
  return Math.max(1, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / WALK_SPEED))
}

/** The source at a place for a given verb and resource, if any. */
export function findSource(
  place: PlaceId,
  verb: HarvestVerb,
  resource?: ResourceKind,
): ResourceSource | undefined {
  return PLACES[place].sources.find(
    (s) => s.verb === verb && (resource === undefined || s.resource === resource),
  )
}
