/**
 * Prophecies: the Creator foretells something, the whole island hears it, and
 * faith rises or falls on whether it comes true.
 *
 * They come from a fixed list, because the engine has to be able to tell, from
 * the log alone, whether one happened. Words the engine could not check would
 * be words a villager had to take on trust.
 */

import { VILLAGER_IDS } from './cast.ts'
import { isEventActive } from './events.ts'
import { record, type LogEntry } from './log.ts'
import { feel, type MiracleResult } from './miracles.ts'
import { HOURS_PER_DAY } from './time.ts'
import type { WorldState } from './world.ts'

export const PROPHECY_KINDS = ['storm', 'fair', 'stranger', 'house', 'festival', 'summit'] as const

export type ProphecyKind = (typeof PROPHECY_KINDS)[number]

export const PROPHECY_STATES = ['open', 'fulfilled', 'broken'] as const

export interface Prophecy {
  tick: number
  kind: ProphecyKind
  /** It must have come true by this tick. */
  deadline: number
  state: (typeof PROPHECY_STATES)[number]
}

export const PROPHECIES: Record<ProphecyKind, { words: string; days: number }> = {
  storm: { words: 'A storm will come within three days.', days: 3 },
  fair: { words: 'No storm will come for three days.', days: 3 },
  stranger: { words: 'A stranger will wash ashore within five days.', days: 5 },
  house: { words: 'A new house will stand within seven days.', days: 7 },
  festival: { words: 'There will be a festival within seven days.', days: 7 },
  summit: { words: 'Someone will reach the glowing summit within seven days.', days: 7 },
}

export const MAX_OPEN_PROPHECIES = 3
export const MAX_PROPHECIES = 20
const FULFILLED_FAITH = 10
const BROKEN_FAITH = -12

/** Why this cannot be foretold right now, or null if it can. */
export function prophecyProblem(world: WorldState, kind: ProphecyKind): string | null {
  const open = world.faith.prophecies.filter((p) => p.state === 'open')
  if (open.some((p) => p.kind === kind)) return 'already foretold'
  if (open.length >= MAX_OPEN_PROPHECIES) return 'too many prophecies are still waiting'
  if ((kind === 'storm' || kind === 'fair') && isEventActive(world, 'storm'))
    return 'a storm is already here'
  if (kind === 'summit' && world.milestones.summitReachedBy.length === VILLAGER_IDS.length)
    return 'everyone has already been to the summit'
  return null
}

export function prophesy(world: WorldState, kind: ProphecyKind): MiracleResult {
  if (!PROPHECY_KINDS.includes(kind)) return { ok: false, reason: 'no such prophecy' }
  const problem = prophecyProblem(world, kind)
  if (problem) return { ok: false, reason: problem }

  const { prophecies } = world.faith
  const deadline = world.tick + PROPHECIES[kind].days * HOURS_PER_DAY
  prophecies.push({ tick: world.tick, kind, deadline, state: 'open' })
  if (prophecies.length > MAX_PROPHECIES) prophecies.splice(0, prophecies.length - MAX_PROPHECIES)
  world.faith.lastActTick = world.tick
  record(world, { type: 'prophesied', prophecy: kind }, true)
  return { ok: true }
}

/** Whether this log entry is the thing foretold (for 'fair', the thing ruled out). */
function matches(entry: LogEntry, kind: ProphecyKind): boolean {
  switch (kind) {
    case 'storm':
    case 'fair':
      return entry.type === 'event-started' && entry.event === 'storm'
    case 'stranger':
      return entry.type === 'event-started' && entry.event === 'stranger'
    case 'house':
      return entry.type === 'structure-completed' && entry.kind === 'house'
    case 'festival':
      return entry.type === 'performance' && entry.festival
    case 'summit':
      return entry.type === 'summit-reached'
  }
}

function happenedSince(world: WorldState, prophecy: Prophecy): boolean {
  for (let i = world.log.length - 1; i >= 0; i--) {
    const entry = world.log[i]!
    if (entry.tick < prophecy.tick) return false
    if (entry.tick <= prophecy.deadline && matches(entry, prophecy.kind)) return true
  }
  return false
}

/** Once an hour: settle the prophecies that came true or ran out of time. */
export function checkProphecies(world: WorldState): void {
  for (const prophecy of world.faith.prophecies) {
    if (prophecy.state !== 'open') continue
    const happened = happenedSince(world, prophecy)
    const over = world.tick >= prophecy.deadline
    if (!happened && !over) continue

    const held = prophecy.kind === 'fair' ? !happened : happened
    prophecy.state = held ? 'fulfilled' : 'broken'
    for (const id of VILLAGER_IDS) feel(world, id, held ? FULFILLED_FAITH : BROKEN_FAITH)
    const type = held ? 'prophecy-fulfilled' : 'prophecy-broken'
    record(world, { type, prophecy: prophecy.kind }, true)
  }
}
