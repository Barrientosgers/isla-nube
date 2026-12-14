/**
 * Minds: what an AI villager adds to the world, and how it gets in.
 *
 * A villager's mind is three small things kept in the world state (plain JSON, so
 * saves, catch-up and replays just work):
 *   - plan:     today's focus, chosen in the morning from a fixed menu
 *   - memories: a diary of nightly reflections, newest last, capped
 *   - whispers: secret messages from the island's owner, or passed on by a
 *               villager who heard one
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
import { translate } from './speech.ts'
import { record } from './log.ts'
import { clockAt, HOURS_PER_DAY } from './time.ts'
import { adjustRelationship, type WorldState } from './world.ts'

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
  /** The island day it is about (often written after midnight). */
  day: number
  kind: 'reflection'
  text: string
  /** Written while a whisper was still on their mind. */
  owner?: true
}

export type Stance = 'pending' | 'believed' | 'doubted'

export interface Whisper {
  tick: number
  text: string
  /** The villager who passed it on, or null if it came from the owner. */
  from: VillagerId | null
  stance: Stance
}

export interface MindState {
  plan: Plan | null
  /** The diary, oldest first. Only the newest MAX_MEMORIES are kept. */
  memories: Memory[]
  /** Oldest first. Only the newest MAX_WHISPERS are kept. */
  whispers: Whisper[]
}

export type Minds = Record<VillagerId, MindState>

/** Diary entries kept per villager (a prompt has a small budget). */
export const MAX_MEMORIES = 12
/** Longest text, in characters, accepted for each kind of words. */
export const MAX_WHY = 120
export const MAX_SAID = 160
export const MAX_REFLECTION = 240
export const MAX_WHISPERS = 5
export const MAX_WHISPER = 160
/** The most one believed whisper can lower how much someone is liked. */
export const MAX_WHISPER_DROP = 15
/** How much a believed whisper lowers liking, when a mind does not say otherwise. */
export const WHISPER_DROP = 10
/** How long a whisper stays on a villager's mind, marking what they say and write. */
export const WHISPER_TRACE_DAYS = 3
/** A diary written before this hour is about the day before. */
const EVENING_HOUR = 21

export type MindResult = { ok: true } | { ok: false; reason: string }

export function emptyMinds(): Minds {
  const minds = {} as Minds
  for (const id of VILLAGER_IDS) minds[id] = { plan: null, memories: [], whispers: [] }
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
  const marked = swayedByOwner(world, id)
  record(world, { type: 'planned', villager: id, focus: raw.focus, target, why }, marked)
  return { ok: true }
}

/** The villager's plan if it is for today, else null. */
export function activePlan(world: WorldState, id: VillagerId): Plan | null {
  const plan = world.minds[id].plan
  return plan && plan.day === clockAt(world.tick).day ? plan : null
}

/** Whether a whisper is still recent enough to be shaping what `id` says. */
export function underWhisper(world: WorldState, id: VillagerId): boolean {
  const since = world.tick - WHISPER_TRACE_DAYS * HOURS_PER_DAY
  return world.minds[id].whispers.some((w) => w.tick > since)
}

/**
 * Whether the owner's doing is shaping what `id` thinks and says, so that it must
 * be marked: a recent whisper, or (for good) the reveal.
 */
function swayedByOwner(world: WorldState, id: VillagerId): boolean {
  return world.revelation !== null || underWhisper(world, id)
}

/** Whether `id` was recently told something by a villager who has a whisper on their mind. */
function heardFromWhispered(world: WorldState, id: VillagerId): boolean {
  const since = world.tick - HOURS_PER_DAY
  for (let i = world.log.length - 1; i >= 0; i--) {
    const entry = world.log[i]!
    if (entry.tick < since) return false
    if (entry.type === 'said' && entry.to === id && underWhisper(world, entry.from)) return true
  }
  return false
}

/**
 * The diary entries `id` may still think with. Entries written under a whisper
 * stop counting once the whisper has faded, so that nothing said after that can
 * come from it without being marked.
 */
export function recallableMemories(world: WorldState, id: VillagerId): Memory[] {
  const { memories } = world.minds[id]
  return swayedByOwner(world, id) ? memories : memories.filter((m) => !m.owner)
}

/** The island day a diary written at `tick` is about. */
export function diaryDay(tick: number): number {
  const { day, hour } = clockAt(tick)
  return hour >= EVENING_HOUR ? day : Math.max(1, day - 1)
}

/** Add a nightly reflection to the diary, dropping the oldest beyond MAX_MEMORIES. */
export function addReflection(
  world: WorldState,
  id: VillagerId,
  raw: unknown,
  day = diaryDay(world.tick),
): MindResult {
  const text = cleanText(raw, MAX_REFLECTION)
  if (!text) return { ok: false, reason: 'reflection is empty' }

  const marked = swayedByOwner(world, id) || heardFromWhispered(world, id)
  const memory: Memory = { tick: world.tick, day, kind: 'reflection', text }
  if (marked) memory.owner = true
  const { memories } = world.minds[id]
  memories.push(memory)
  if (memories.length > MAX_MEMORIES) memories.splice(0, memories.length - MAX_MEMORIES)
  record(world, { type: 'reflected', villager: id, text }, marked)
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

  const spoken = translate(world, from, to, text)
  record(world, { type: 'said', from, to, text, ...spoken }, swayedByOwner(world, from))
  return { ok: true }
}

function addWhisper(world: WorldState, id: VillagerId, text: string, from: VillagerId | null) {
  const { whispers } = world.minds[id]
  whispers.push({ tick: world.tick, text, from, stance: 'pending' })
  if (whispers.length > MAX_WHISPERS) whispers.splice(0, whispers.length - MAX_WHISPERS)
}

/** The owner whispers to a villager, who has yet to decide what to make of it. */
export function sendWhisper(world: WorldState, to: unknown, raw: unknown): MindResult {
  if (!isVillagerId(to)) return { ok: false, reason: 'no such villager' }
  const text = cleanText(raw, MAX_WHISPER)
  if (!text) return { ok: false, reason: 'nothing was whispered' }

  addWhisper(world, to, text, null)
  record(world, { type: 'whispered', to, text }, true)
  return { ok: true }
}

/** The oldest whisper `id` has not made up their mind about, or null. */
export function pendingWhisper(world: WorldState, id: VillagerId): Whisper | null {
  return world.minds[id].whispers.find((w) => w.stance === 'pending') ?? null
}

/**
 * Apply what a villager decided about their oldest pending whisper. `raw` is
 * ideally { believe, tell?, about?, drop? }:
 *   - believe: whether they take it as true
 *   - tell:    someone to pass it on to (otherwise they keep it), never someone
 *              the whisper names. A whisper that was already passed on stops
 *              there, so rumors cannot loop.
 *   - about:   who it makes them like less, only if they believe it
 *   - drop:    by how much, at most MAX_WHISPER_DROP
 */
export function resolveWhisper(world: WorldState, id: VillagerId, raw: unknown): MindResult {
  const whisper = pendingWhisper(world, id)
  if (!whisper) return { ok: false, reason: 'no whisper is waiting' }
  if (!isRecord(raw) || typeof raw.believe !== 'boolean')
    return { ok: false, reason: 'no decision to believe or not' }
  const believed = raw.believe

  const canTell = whisper.from === null && isVillagerId(raw.tell) && raw.tell !== id
  const tell =
    canTell && !namedIn(whisper.text, id).includes(raw.tell as VillagerId)
      ? (raw.tell as VillagerId)
      : null
  const wanted = Number.isFinite(raw.drop) ? Math.round(raw.drop as number) : 0
  let drop = Math.min(MAX_WHISPER_DROP, Math.max(0, wanted))
  let about = believed && isVillagerId(raw.about) && raw.about !== id ? raw.about : null
  if (about === null || drop === 0) {
    about = null
    drop = 0
  }

  whisper.stance = believed ? 'believed' : 'doubted'
  if (about) adjustRelationship(world, id, about, -drop)
  record(world, { type: 'whisper-decided', villager: id, believed, told: tell, about, drop }, true)
  if (tell) {
    addWhisper(world, tell, whisper.text, id)
    // Passing it on is something said aloud, so it shows in the conversations.
    recordSaid(world, id, tell, `Have you heard? ${whisper.text}`)
  }
  return { ok: true }
}

/** The villagers a text mentions by name, leaving out `self`. */
export function namedIn(text: string, self: VillagerId): VillagerId[] {
  return VILLAGER_IDS.filter((id) => id !== self && new RegExp(`\\b${id}\\b`, 'i').test(text))
}
