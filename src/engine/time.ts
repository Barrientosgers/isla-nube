/**
 * Island time. One tick = one in-game hour.
 *
 * The world stores only `tick` (hours since the start of day 1). Everything
 * else (day, season, year, night) is derived, so it can never drift out of sync.
 */

export const HOURS_PER_DAY = 24
export const DAYS_PER_SEASON = 7
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASONS.length

/** The world begins at dawn on day 1. */
export const START_HOUR = 6

export type Season = (typeof SEASONS)[number]

export interface Clock {
  tick: number
  /** Hour of the day, 0-23. */
  hour: number
  /** Day number since the world began, starting at 1. */
  day: number
  /** Day within the current season, 1-7. */
  dayOfSeason: number
  season: Season
  /** Year number, starting at 1. */
  year: number
  isNight: boolean
}

/** Sunset and sunrise hours by season: winter nights are long. */
export const DAYLIGHT: Record<Season, { sunrise: number; sunset: number }> = {
  spring: { sunrise: 6, sunset: 20 },
  summer: { sunrise: 5, sunset: 21 },
  autumn: { sunrise: 7, sunset: 19 },
  winter: { sunrise: 8, sunset: 17 },
}

export function clockAt(tick: number): Clock {
  if (!Number.isInteger(tick) || tick < 0) throw new RangeError(`clockAt: invalid tick ${tick}`)
  const hour = tick % HOURS_PER_DAY
  const dayIndex = Math.floor(tick / HOURS_PER_DAY)
  const season = SEASONS[Math.floor(dayIndex / DAYS_PER_SEASON) % SEASONS.length]
  const { sunrise, sunset } = DAYLIGHT[season]
  return {
    tick,
    hour,
    day: dayIndex + 1,
    dayOfSeason: (dayIndex % DAYS_PER_SEASON) + 1,
    season,
    year: Math.floor(dayIndex / DAYS_PER_YEAR) + 1,
    isNight: hour < sunrise || hour >= sunset,
  }
}

/** First tick of a given day (at midnight). */
export function tickAtStartOfDay(day: number): number {
  return (day - 1) * HOURS_PER_DAY
}

/** "Year 1, spring day 3, 14:00" */
export function formatClock(clock: Clock): string {
  const hh = String(clock.hour).padStart(2, '0')
  return `Year ${clock.year}, ${clock.season} day ${clock.dayOfSeason}, ${hh}:00`
}
