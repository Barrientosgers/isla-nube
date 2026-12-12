import { describe, expect, it } from 'vitest'
import { PLACES, VILLAGER_IDS, createWorld } from '../engine/index.ts'
import {
  PICK_RADIUS,
  fitMap,
  lerpPoint,
  positionOf,
  structurePoint,
  toMap,
  toScreen,
  villagerAt,
} from './layout.ts'

describe('layout', () => {
  it('interpolates between two points', () => {
    expect(lerpPoint({ x: 0, y: 0 }, { x: 10, y: 20 }, 0.25)).toEqual({ x: 2.5, y: 5 })
  })

  it('stands villagers at the same place side by side, without overlapping', () => {
    const world = createWorld(1)
    const spots = VILLAGER_IDS.map((id) => positionOf(world, id))
    expect(new Set(spots.map((p) => `${p.x},${p.y}`)).size).toBe(6)
    for (const p of spots) expect(Math.abs(p.x - PLACES.village.x)).toBeLessThan(15)
  })

  it('places a walker along the path by hours walked', () => {
    const world = createWorld(1)
    // Village -> Pico Nube is 3 hours; after 1 hour, a third of the way.
    world.villagers.luma.travel = { to: 'pico-nube', hoursLeft: 2 }
    const p = positionOf(world, 'luma')
    const a = PLACES.village
    const b = PLACES['pico-nube']
    expect(p.x).toBeCloseTo(a.x + (b.x - a.x) / 3)
    expect(p.y).toBeCloseTo(a.y + (b.y - a.y) / 3)
  })

  it('gives each house its own plot in the Village', () => {
    const plots = [0, 1, 2, 3, 4, 5, 6].map((i) => structurePoint('house', i))
    expect(new Set(plots.map((p) => `${p.x},${p.y}`)).size).toBe(7)
  })

  it('fits the map in the middle of any canvas, keeping proportions', () => {
    const wide = fitMap(1200, 600)
    const topLeft = toScreen({ x: 0, y: 0 }, wide)
    const bottomRight = toScreen({ x: 100, y: 100 }, wide)
    expect(bottomRight.x - topLeft.x).toBeCloseTo(bottomRight.y - topLeft.y)
    expect((topLeft.x + bottomRight.x) / 2).toBeCloseTo(600)
    expect((topLeft.y + bottomRight.y) / 2).toBeCloseTo(300)
    expect(topLeft.y).toBeGreaterThan(0)
  })
})

describe('picking villagers', () => {
  const positions = Object.fromEntries(
    VILLAGER_IDS.map((id, i) => [id, { x: 10 + i * 10, y: 50 }]),
  ) as Record<(typeof VILLAGER_IDS)[number], { x: number; y: number }>

  it('turns screen pixels back into map units', () => {
    const vp = fitMap(800, 600)
    expect(toMap(toScreen({ x: 37, y: 62 }, vp), vp)).toEqual({
      x: expect.closeTo(37, 6),
      y: expect.closeTo(62, 6),
    })
  })

  it('picks the villager under the click', () => {
    expect(villagerAt(positions, { x: 30.5, y: 51 })).toBe('tavi')
  })

  it('picks the nearest one when two are in reach', () => {
    const close = { ...positions, mei: { x: 31, y: 50 } }
    expect(villagerAt(close, { x: 30.8, y: 50 })).toBe('mei')
  })

  it('returns null on empty ground, just past the pick radius', () => {
    expect(villagerAt(positions, { x: 30, y: 50 + PICK_RADIUS + 0.1 })).toBeNull()
    expect(villagerAt(positions, { x: 95, y: 5 })).toBeNull()
  })
})
