/**
 * How the visitor looks after themselves when the owner has chosen nothing:
 * eat, find food when hungry, and sleep in the Village. It never wanders
 * without a need, so the owner stays where they put themselves. Also used to
 * fast-forward through time away.
 */

import {
  PLACES,
  PLACE_IDS,
  clockAt,
  isEventActive,
  isVisitorFree,
  travelHours,
  type PlaceId,
  type VisitorAction,
  type WorldState,
} from '../engine/index.ts'

const HUNGRY = 40
const STARVING = 25
const TIRED = 30
const COLD = 35

export function careForVisitor(world: WorldState): VisitorAction | undefined {
  const v = world.visitor
  if (!v || !isVisitorFree(world)) return undefined
  const { needs } = v
  const canEat = v.inventory.food > 0 || (v.location === 'village' && world.stockpile.food > 0)
  if (needs.food < HUNGRY && canEat) return { type: 'eat' }
  if (needs.food < STARVING) {
    const search = findFood(world, v.location)
    if (search) return search
  }
  if (clockAt(world.tick).isNight || needs.energy < TIRED || needs.warmth < COLD)
    return v.location === 'village' ? { type: 'sleep' } : { type: 'move', to: 'village' }
  if (needs.food < HUNGRY) return findFood(world, v.location)
  return undefined
}

/** Toward the nearest food that can be had now, or nothing if there is none. */
function findFood(world: WorldState, from: PlaceId): VisitorAction | undefined {
  const distance = (place: PlaceId) => (place === from ? 0 : travelHours(from, place))
  const stored: PlaceId[] = world.stockpile.food > 0 ? ['village'] : []
  const growing = isEventActive(world, 'storm')
    ? []
    : PLACE_IDS.filter(
        (place) =>
          (world.places[place].stock.food ?? 0) > 0 &&
          PLACES[place].sources.some((s) => s.resource === 'food'),
      )
  const [best] = [...stored, ...growing].sort((a, b) => distance(a) - distance(b))
  if (!best) return undefined
  if (best !== from) return { type: 'move', to: best }
  const source = PLACES[from].sources.find((s) => s.resource === 'food')
  return source ? { type: source.verb } : undefined
}
