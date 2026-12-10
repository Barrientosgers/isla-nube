import { describe, expect, it } from 'vitest'
import { SEASONS, VILLAGER_IDS } from '../engine/index.ts'
import { NIGHT_SKY, VILLAGER_LOOKS, daylight, luminance, mix, skyColor } from './palette.ts'

describe('palette', () => {
  it('mixes colors', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000')
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mix('#000000', '#ffffff', 7)).toBe('#ffffff')
  })

  it('is full day at noon and full night at midnight, in every season', () => {
    for (const s of SEASONS) {
      expect(daylight(s, 12)).toBe(1)
      expect(daylight(s, 0)).toBe(0)
      expect(skyColor(s, 0)).toBe(NIGHT_SKY)
    }
  })

  it('fades smoothly at dusk', () => {
    const a = daylight('spring', 19, 0.6)
    const b = daylight('spring', 20, 0)
    const c = daylight('spring', 20, 0.4)
    expect(a).toBeGreaterThan(b)
    expect(b).toBeGreaterThan(c)
  })

  it('gets dark earlier in winter than in summer', () => {
    expect(luminance(skyColor('winter', 18))).toBeLessThan(luminance(skyColor('summer', 18)))
  })

  it('gives every villager a different color', () => {
    const bodies = VILLAGER_IDS.map((id) => VILLAGER_LOOKS[id].body)
    expect(new Set(bodies).size).toBe(6)
  })
})
