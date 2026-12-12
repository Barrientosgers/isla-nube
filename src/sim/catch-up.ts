/**
 * Catch-up: the island keeps living while the page is closed or hidden.
 *
 * Nothing runs while you are away (the site is static, with no server). Instead,
 * when you come back we work out how much island time "should" have passed and
 * simulate it all at once with RuleBrain, which is fast: about 16 ms for a
 * whole island month. Because the engine is deterministic, the result is the
 * same as if it had been running the whole time on the rule brain.
 *
 * The rate is slower than live play (1 real hour = 1 island day) and capped,
 * so a week away doesn't turn into years of history.
 */

import { fastForward } from '../brains/runner.ts'
import { DAYS_PER_YEAR, HOURS_PER_DAY, type WorldState } from '../engine/index.ts'
import { buildRecap, snapshotBefore, type Recap } from './recap.ts'

/** Real milliseconds per island hour while away: 1 real hour = 1 island day. */
export const AWAY_MS_PER_HOUR = (60 * 60 * 1000) / HOURS_PER_DAY
/** At most one island year (28 days) per return. */
export const MAX_CATCH_UP_HOURS = DAYS_PER_YEAR * HOURS_PER_DAY

export interface AwayTime {
  hours: number
  /** True when the time away was longer than the cap. */
  capped: boolean
}

/** Island hours owed for `awayMs` of real time. A clock that went backwards counts as 0. */
export function islandHoursAway(awayMs: number): AwayTime {
  const owed = Number.isFinite(awayMs) ? Math.floor(Math.max(0, awayMs) / AWAY_MS_PER_HOUR) : 0
  return { hours: Math.min(owed, MAX_CATCH_UP_HOURS), capped: owed > MAX_CATCH_UP_HOURS }
}

export interface CatchUpResult extends AwayTime {
  awayMs: number
  recap: Recap
}

/** Advance `world` for the time away and summarize it. Returns null if no hours are owed. */
export function catchUp(world: WorldState, awayMs: number): CatchUpResult | null {
  const away = islandHoursAway(awayMs)
  if (away.hours === 0) return null

  const before = snapshotBefore(world)
  const firstNew = world.log.length
  fastForward(world, away.hours)
  return { ...away, awayMs, recap: buildRecap(before, world, world.log.slice(firstNew)) }
}
