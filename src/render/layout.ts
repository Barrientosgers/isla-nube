/**
 * Layout math for drawing the island. Pure functions, no canvas: easy to test.
 *
 * "Map units" are the engine's 0..100 coordinates. The viewport converts them
 * to screen pixels, keeping the island centered and its proportions intact.
 */

import {
  PLACES,
  VILLAGER_IDS,
  travelHours,
  type PlaceId,
  type StructureKind,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'

export interface Point {
  x: number
  y: number
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export const lerpPoint = (a: Point, b: Point, t: number): Point => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
})

export function placePoint(id: PlaceId): Point {
  return { x: PLACES[id].x, y: PLACES[id].y }
}

/** Gap between villagers standing at the same place, in map units. */
const SPOT_GAP = 4.5
/** Villagers stand a little below the center of a place's drawing. */
const SPOT_DROP = 7

/**
 * Where a villager is, in map units. Walkers are placed along the straight
 * path by how many hours of the trip are done; villagers at the same place
 * stand side by side.
 */
export function positionOf(world: WorldState, id: VillagerId): Point {
  const v = world.villagers[id]
  if (v.travel) {
    const total = travelHours(v.location, v.travel.to)
    const done = (total - v.travel.hoursLeft) / total
    return lerpPoint(placePoint(v.location), placePoint(v.travel.to), done)
  }
  const here = VILLAGER_IDS.filter(
    (o) => world.villagers[o].travel === null && world.villagers[o].location === v.location,
  )
  const i = here.indexOf(id)
  const center = placePoint(v.location)
  return { x: center.x + (i - (here.length - 1) / 2) * SPOT_GAP, y: center.y + SPOT_DROP }
}

/** The newcomer stands a little below the villagers' row. */
const VISITOR_DROP = 5.5

/** Where the newcomer is, in map units, or null if nobody has joined. */
export function visitorPosition(world: WorldState): Point | null {
  const v = world.visitor
  if (!v) return null
  if (v.travel) {
    const total = travelHours(v.location, v.travel.to)
    const done = (total - v.travel.hoursLeft) / total
    return lerpPoint(placePoint(v.location), placePoint(v.travel.to), done)
  }
  const center = placePoint(v.location)
  return { x: center.x, y: center.y + SPOT_DROP + VISITOR_DROP }
}

/** Village building plots, as offsets from the Village center (map units). */
const HOUSE_PLOTS: Point[] = [
  { x: -11, y: -3 },
  { x: -12, y: 6 },
  { x: 13, y: 6 },
  { x: -4, y: -9 },
  { x: -19, y: 1 },
  { x: 19, y: -1 },
]

/** Where the n-th building of a kind stands, in map units. */
export function structurePoint(kind: StructureKind, index: number): Point {
  const village = placePoint('village')
  if (kind === 'fire') return { x: village.x, y: village.y + 1 }
  if (kind === 'shrine') return { x: village.x + 6, y: village.y - 8 }
  if (kind === 'church') return { x: village.x + 12, y: village.y - 11 }
  const plot = HOUSE_PLOTS[index % HOUSE_PLOTS.length]
  // Beyond the first ring, push further out.
  const ring = 1 + Math.floor(index / HOUSE_PLOTS.length) * 0.6
  return { x: village.x + plot.x * ring, y: village.y + plot.y * ring }
}

export interface Viewport {
  /** Pixels per map unit. */
  scale: number
  offsetX: number
  offsetY: number
  width: number
  height: number
}

/** Map units of empty space kept around the 0..100 map. */
const MARGIN = 6

/** Fit the 100 x 100 map into a canvas, centered, keeping proportions. */
export function fitMap(width: number, height: number): Viewport {
  const span = 100 + MARGIN * 2
  const scale = Math.max(0.01, Math.min(width / span, height / span))
  return {
    scale,
    offsetX: (width - 100 * scale) / 2,
    offsetY: (height - 100 * scale) / 2,
    width,
    height,
  }
}

export function toScreen(p: Point, vp: Viewport): Point {
  return { x: vp.offsetX + p.x * vp.scale, y: vp.offsetY + p.y * vp.scale }
}

/** The opposite of `toScreen`: a pixel position back to map units. */
export function toMap(p: Point, vp: Viewport): Point {
  return { x: (p.x - vp.offsetX) / vp.scale, y: (p.y - vp.offsetY) / vp.scale }
}

/** How close, in map units, a click must be to a villager to pick them. */
export const PICK_RADIUS = 3.5

/** The villager nearest to `point` (map units) within PICK_RADIUS, or null. */
export function villagerAt(positions: Record<VillagerId, Point>, point: Point): VillagerId | null {
  let best: VillagerId | null = null
  let bestDistance = PICK_RADIUS
  for (const id of VILLAGER_IDS) {
    const distance = Math.hypot(positions[id].x - point.x, positions[id].y - point.y)
    if (distance <= bestDistance) {
      best = id
      bestDistance = distance
    }
  }
  return best
}
