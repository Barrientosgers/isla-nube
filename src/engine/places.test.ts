import { describe, expect, it } from 'vitest'
import { PLACES, PLACE_IDS, findSource, travelHours } from './places.ts'

describe('island map', () => {
  it('has the eight places from the brief, keyed by their own id', () => {
    expect(PLACE_IDS).toHaveLength(8)
    for (const id of PLACE_IDS) expect(PLACES[id].id).toBe(id)
  })

  it('keeps every place on the 100 x 100 map', () => {
    for (const id of PLACE_IDS) {
      const { x, y } = PLACES[id]
      expect(x >= 0 && x <= 100 && y >= 0 && y <= 100).toBe(true)
    }
  })

  it('has symmetric travel times of at least one hour', () => {
    for (const a of PLACE_IDS) {
      expect(travelHours(a, a)).toBe(0)
      for (const b of PLACE_IDS) {
        if (a === b) continue
        expect(travelHours(a, b)).toBeGreaterThanOrEqual(1)
        expect(travelHours(a, b)).toBe(travelHours(b, a))
      }
    }
  })

  it('keeps everything within half a day of the Village', () => {
    for (const id of PLACE_IDS) expect(travelHours('village', id)).toBeLessThanOrEqual(4)
  })

  it('has valid resource sources', () => {
    for (const id of PLACE_IDS) {
      for (const s of PLACES[id].sources) {
        expect(s.initial).toBeLessThanOrEqual(s.max)
        expect(s.perHour).toBeGreaterThan(0)
      }
    }
  })

  it('finds sources by verb and resource', () => {
    expect(findSource('river', 'fish')?.resource).toBe('food')
    expect(findSource('forest', 'chop', 'wood')?.perHour).toBe(2)
    expect(findSource('village', 'gather')).toBeUndefined()
  })

  it('leaves the Berry Fields bare in winter', () => {
    expect(findSource('berry-fields', 'gather')?.regrowPerDay.winter).toBe(0)
  })
})
