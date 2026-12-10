import { describe, expect, it } from 'vitest'
import { PLACES, VILLAGER_IDS, createWorld } from '../engine/index.ts'
import { fitMap, lerpPoint, positionOf, structurePoint, toScreen } from './layout.ts'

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
