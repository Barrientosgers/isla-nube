import { describe, expect, it } from 'vitest'
import { createWorld } from '../engine/index.ts'
import { drought, faith, runIsland, translator, yearAlone } from './experiments.ts'

const seeds = [1, 2, 3]

describe('experiments', () => {
  it('runs to the end of the last day, noting each new day once', () => {
    const days: number[] = []
    const world = runIsland(42, 3, (_, day) => days.push(day))
    expect(days).toEqual([2, 3])
    expect(world.tick).toBe(72)
    expect(createWorld(42).tick).toBeLessThan(72)
  })

  it('gives the same numbers every time', () => {
    expect(yearAlone(seeds)).toEqual(yearAlone(seeds))
  })

  it('really starts the drought on day 8', () => {
    let start = 0
    const world = runIsland(1, 12, (w, day) => {
      if (day === 8) start = w.tick
    })
    expect(start).toBe(7 * 24)
    expect(world.tick).toBe(12 * 24)
    const result = drought(seeds)
    expect(result.dry).not.toEqual(result.calm)
  })

  it('moves faith the way each Creator should', () => {
    const [silent, kind, cruel] = faith(seeds).rows
    expect(silent.faith).toBe(30)
    expect(kind.faith).toBeGreaterThan(silent.faith)
    expect(cruel.faith).toBeLessThan(silent.faith)
  })

  it('scores the Translator against the dictionary', () => {
    for (const row of translator(seeds).rows) {
      expect(row.right).toBeGreaterThan(0)
      expect(row.right).toBeLessThanOrEqual(row.guessed)
      expect(row.guessed).toBeLessThanOrEqual(row.words)
    }
  })
})
