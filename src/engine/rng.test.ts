import { describe, expect, it } from 'vitest'
import { chance, nextFloat, nextU32, pick, randInt, seedRng, type RngState } from './rng.ts'

const take = (state: RngState, n: number) => Array.from({ length: n }, () => nextU32(state))

describe('seeded RNG', () => {
  it('gives the same sequence for the same seed', () => {
    expect(take(seedRng(42), 100)).toEqual(take(seedRng(42), 100))
  })

  it('gives different sequences for different (even adjacent) seeds', () => {
    expect(take(seedRng(42), 10)).not.toEqual(take(seedRng(43), 10))
  })

  it('keeps its state as plain JSON numbers and resumes after a round trip', () => {
    const a = seedRng(7)
    take(a, 50)
    const b = JSON.parse(JSON.stringify(a)) as RngState
    expect(b).toStrictEqual(a)
    expect(take(b, 20)).toEqual(take(a, 20))
    for (const word of a) expect(Number.isInteger(word) && word >= 0 && word < 2 ** 32).toBe(true)
  })

  it('produces floats in [0, 1)', () => {
    const s = seedRng(1)
    for (let i = 0; i < 10_000; i++) {
      const f = nextFloat(s)
      expect(f >= 0 && f < 1).toBe(true)
    }
  })

  it('produces integers in range, roughly uniformly', () => {
    const s = seedRng(2)
    const counts = [0, 0, 0, 0, 0, 0]
    const draws = 60_000
    for (let i = 0; i < draws; i++) counts[randInt(s, 0, 5)]++
    for (const c of counts) expect(Math.abs(c - draws / 6)).toBeLessThan((draws / 6) * 0.05)
  })

  it('respects probabilities in chance()', () => {
    const s = seedRng(3)
    let hits = 0
    for (let i = 0; i < 20_000; i++) if (chance(s, 0.25)) hits++
    expect(hits / 20_000).toBeCloseTo(0.25, 1)
  })

  it('rejects invalid input', () => {
    const s = seedRng(4)
    expect(() => randInt(s, 5, 1)).toThrow(RangeError)
    expect(() => pick(s, [])).toThrow(RangeError)
  })
})
