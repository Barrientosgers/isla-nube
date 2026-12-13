/**
 * Commandments: the Creator tells the island what to do, and each villager
 * decides whether to. How much choice they have is the obedience setting:
 *
 *   devoted    always obey
 *   faithful   obey, except commands that would harm the village right now
 *   free       (default) obey only if they believe enough
 *
 * A commandment only nudges what a villager does with time their needs leave
 * free. The engine still validates every action.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import { isEventActive } from './events.ts'
import { record } from './log.ts'
import type { MiracleResult } from './miracles.ts'
import { clockAt, HOURS_PER_DAY } from './time.ts'
import type { WorldState } from './world.ts'

export const COMMAND_KINDS = ['share', 'rest', 'build', 'gather', 'festival'] as const

export type CommandKind = (typeof COMMAND_KINDS)[number]

export const OBEDIENCE_KINDS = ['devoted', 'faithful', 'free'] as const

export type Obedience = (typeof OBEDIENCE_KINDS)[number]

export interface Commandment {
  tick: number
  kind: CommandKind
  until: number
}

export const COMMANDMENTS: Record<CommandKind, string> = {
  share: 'Share your food.',
  rest: 'Rest, and do no work.',
  build: 'Build for one another.',
  gather: 'Gather for the village.',
  festival: 'Celebrate together.',
}

export const COMMAND_DAYS = 2
/** Faith needed to obey under free will. */
export const OBEY_FAITH = 40
/** Stored food below which idleness or feasting would hurt the village. */
const LEAN_STORE = 6

/** Whether following this would harm the village right now. */
export function isHarmful(world: WorldState, kind: CommandKind): boolean {
  const lean = world.stockpile.food < LEAN_STORE
  if (kind === 'rest') return lean || clockAt(world.tick).season === 'winter'
  if (kind === 'festival') return lean || isEventActive(world, 'storm')
  return false
}

/** The commandment still in force, or null. */
export function activeCommandment(world: WorldState): Commandment | null {
  const command = world.faith.commandment
  return command && world.tick < command.until ? command : null
}

function wouldObey(world: WorldState, id: VillagerId, kind: CommandKind): boolean {
  const { obedience, levels } = world.faith
  if (obedience === 'devoted') return true
  if (obedience === 'faithful') return !isHarmful(world, kind)
  return levels[id] >= OBEY_FAITH
}

/** The commandment `id` is following, or null if there is none or they are not. */
export function obeyedCommandment(world: WorldState, id: VillagerId): CommandKind | null {
  const command = activeCommandment(world)
  return command && wouldObey(world, id, command.kind) ? command.kind : null
}

/** Give a commandment. It replaces any before it. */
export function command(world: WorldState, kind: CommandKind): MiracleResult {
  if (!COMMAND_KINDS.includes(kind)) return { ok: false, reason: 'no such commandment' }
  const until = world.tick + COMMAND_DAYS * HOURS_PER_DAY
  world.faith.commandment = { tick: world.tick, kind, until }
  world.faith.lastActTick = world.tick
  const obey = VILLAGER_IDS.filter((id) => wouldObey(world, id, kind))
  record(world, { type: 'commanded', command: kind, obey }, true)
  return { ok: true }
}

export function setObedience(world: WorldState, obedience: Obedience): void {
  if (OBEDIENCE_KINDS.includes(obedience)) world.faith.obedience = obedience
}
