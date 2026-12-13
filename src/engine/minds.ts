/**
 * Minds: what an AI villager adds to the world, and how it gets in.
 *
 * A villager's mind is two small things kept in the world state (plain JSON, so
 * saves, catch-up and replays just work):
 *   - plan:     today's focus, chosen in the morning from a fixed menu
 *   - memories: a diary of nightly reflections, newest last, capped
 * Spoken lines go in the log as `said` entries.
 *
 * Everything here arrives from a brain, and a brain (especially a language
 * model) is untrusted: it may send a made-up focus, a villager who does not
 * exist, a novel's worth of text. So, like actions, every input is checked and
 * cleaned before it touches the world, and the functions say why they refused.
 * Words never change the game by themselves: a plan only nudges what RuleBrain
 * prefers, and the engine still validates every action.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import { record } from './log.ts'
import { clockAt } from './time.ts'
import type { WorldState } from './world.ts'

/** The menu of morning focuses a villager can pick from. */
export const FOCUS_KINDS = [
  'food',
  'wood',
  'stone',
  'build',
  'explore',
  'invent',
  'socialize',
  'trade',
  'perform',
  'rest',
] as const

export type Focus = (typeof FOCUS_KINDS)[number]

export interface Plan {
  /** The island day the plan is for; it expires when the day changes. */
  day: number
  focus: Focus
  /** Someone to spend the day with or trade with, if the plan names one. */
  target: VillagerId | null
  why: string
}

export interface Memory {
  tick: number
  kind: 'reflection'
  text: string
}

export interface MindState {
  plan: Plan | null
  /** The diary, oldest first. Only the newest MAX_MEMORIES are kept. */
  memories: Memory[]
}

export type Minds = Record<VillagerId, MindState>

/** Diary entries kept per villager (a prompt has a small budget). */
export const MAX_MEMORIES = 12
/** Longest text, in characters, accepted for each kind of words. */
export const MAX_WHY = 120
export const MAX_SAID = 160
export const MAX_REFLECTION = 240

export type MindResult = { ok: true } | { ok: false; reason: string }

export function emptyMinds(): Minds {
  const minds = {} as Minds
  for (const id of VILLAGER_IDS) minds[id] = { plan: null, memories: [] }
  return minds
}

export function isFocus(value: unknown): value is Focus {
  return (FOCUS_KINDS as readonly unknown[]).includes(value)
}

export function isVillagerId(value: unknown): value is VillagerId {
  return (VILLAGER_IDS as readonly unknown[]).includes(value)
}

/**
 * Words from outside, made safe: control characters and line breaks become
 * spaces, runs of spaces collapse, the ends are trimmed, and anything longer
 * than `max` characters is cut with an ellipsis. Null if nothing is left.
 */
export function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null
  const spaced = Array.from(raw, (ch) => {
    const code = ch.charCodeAt(0)
    return code < 32 || code === 127 ? ' ' : ch
  }).join('')
  const text = spaced.replace(/\s+/g, ' ').trim()
  if (text === '') return null
  const chars = Array.from(text)
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join('')}…`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Set a villager's plan for today. `raw` is whatever the brain sent, ideally
 * { focus, target?, why? }. The focus must be on the menu. A target that is not
 * another villager is dropped rather than refusing the whole plan.
 */
export function setPlan(world: WorldState, id: VillagerId, raw: unknown): MindResult {
  if (!isRecord(raw)) return { ok: false, reason: 'plan is not an object' }
  if (!isFocus(raw.focus)) return { ok: false, reason: 'focus is not on the menu' }
  const target = isVillagerId(raw.target) && raw.target !== id ? raw.target : null
  const why = cleanText(raw.why, MAX_WHY) ?? ''

  world.minds[id].plan = { day: clockAt(world.tick).day, focus: raw.focus, target, why }
  record(world, { type: 'planned', villager: id, focus: raw.focus, target, why })
  return { ok: true }
}

/** The villager's plan if it is for today, else null. */
export function activePlan(world: WorldState, id: VillagerId): Plan | null {
  const plan = world.minds[id].plan
  return plan && plan.day === clockAt(world.tick).day ? plan : null
}

/** Add a nightly reflection to the diary, dropping the oldest beyond MAX_MEMORIES. */
export function addReflection(world: WorldState, id: VillagerId, raw: unknown): MindResult {
  const text = cleanText(raw, MAX_REFLECTION)
  if (!text) return { ok: false, reason: 'reflection is empty' }

  const { memories } = world.minds[id]
  memories.push({ tick: world.tick, kind: 'reflection', text })
  if (memories.length > MAX_MEMORIES) memories.splice(0, memories.length - MAX_MEMORIES)
  record(world, { type: 'reflected', villager: id, text })
  return { ok: true }
}

/** Record something `from` said to `to`. Words only: this never changes feelings or needs. */
export function recordSaid(
  world: WorldState,
  from: VillagerId,
  to: unknown,
  raw: unknown,
): MindResult {
  if (!isVillagerId(to)) return { ok: false, reason: 'no such listener' }
  if (to === from) return { ok: false, reason: 'cannot talk to yourself' }
  const text = cleanText(raw, MAX_SAID)
  if (!text) return { ok: false, reason: 'nothing was said' }

  record(world, { type: 'said', from, to, text })
  return { ok: true }
}
