import { describe, expect, it } from 'vitest'
import { DAYS_PER_YEAR, START_HOUR, clockAt, formatClock, tickAtStartOfDay } from './time.ts'

describe('island clock', () => {
  it('starts at dawn on day 1 of spring, year 1', () => {
    const c = clockAt(START_HOUR)
    expect(c).toMatchObject({ hour: 6, day: 1, dayOfSeason: 1, season: 'spring', year: 1 })
    expect(c.isNight).toBe(false)
  })

  it('rolls over days, seasons and years', () => {
    expect(clockAt(tickAtStartOfDay(2)).day).toBe(2)
    expect(clockAt(tickAtStartOfDay(8))).toMatchObject({ season: 'summer', dayOfSeason: 1 })
    expect(clockAt(tickAtStartOfDay(22))).toMatchObject({ season: 'winter', dayOfSeason: 1 })
    expect(clockAt(tickAtStartOfDay(28))).toMatchObject({ season: 'winter', dayOfSeason: 7 })
    expect(clockAt(tickAtStartOfDay(DAYS_PER_YEAR + 1))).toMatchObject({
      season: 'spring',
      year: 2,
    })
  })

  it('has longer nights in winter than in summer', () => {
    const nightHours = (day: number) =>
      Array.from({ length: 24 }, (_, h) => clockAt(tickAtStartOfDay(day) + h)).filter(
        (c) => c.isNight,
      ).length
    expect(nightHours(22)).toBeGreaterThan(nightHours(8))
    expect(nightHours(22)).toBe(15)
    expect(nightHours(8)).toBe(8)
  })

  it('formats a readable time', () => {
    expect(formatClock(clockAt(tickAtStartOfDay(3) + 14))).toBe('Year 1, spring day 3, 14:00')
  })

  it('rejects invalid ticks', () => {
    expect(() => clockAt(-1)).toThrow(RangeError)
    expect(() => clockAt(1.5)).toThrow(RangeError)
  })
})
