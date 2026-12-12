import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { createWorld } from '../engine/index.ts'
import { AWAY_MS_PER_HOUR, MAX_CATCH_UP_HOURS, catchUp, islandHoursAway } from './catch-up.ts'

const HOUR_MS = 60 * 60 * 1000

describe('islandHoursAway', () => {
  it('turns one real hour into one island day', () => {
    expect(islandHoursAway(HOUR_MS)).toStrictEqual({ hours: 24, capped: false })
    expect(AWAY_MS_PER_HOUR).toBe(150_000)
  })

  it('only counts whole island hours', () => {
    expect(islandHoursAway(149_999).hours).toBe(0)
    expect(islandHoursAway(150_000).hours).toBe(1)
  })

  it('caps a long absence at one island year', () => {
    expect(islandHoursAway(30 * 24 * HOUR_MS)).toStrictEqual({
      hours: MAX_CATCH_UP_HOURS,
      capped: true,
    })
    expect(MAX_CATCH_UP_HOURS).toBe(28 * 24)
  })

  it('treats a clock that went backwards, or nonsense, as no time', () => {
    for (const ms of [-HOUR_MS, Number.NaN, Number.POSITIVE_INFINITY])
      expect(islandHoursAway(ms).hours).toBe(0)
  })
})

describe('catchUp', () => {
  it('does nothing for a short absence', () => {
    const world = createWorld(3)
    const copy = structuredClone(world)
    expect(catchUp(world, 60_000)).toBeNull()
    expect(world).toStrictEqual(copy)
  })

  it('gives exactly the same island as running the rule brain the whole time', () => {
    const away = createWorld(3)
    const stayed = createWorld(3)
    const result = catchUp(away, 2 * HOUR_MS)
    fastForward(stayed, 48)
    expect(away).toStrictEqual(stayed)
    expect(result).toMatchObject({ hours: 48, capped: false, awayMs: 2 * HOUR_MS })
  })

  it('summarizes the time away', () => {
    const world = createWorld(3)
    const result = catchUp(world, 3 * HOUR_MS)
    expect(result?.recap).toMatchObject({ hours: 72, fromDay: 1, toDay: 4 })
  })
})
