/**
 * Prompt builders for the three things a local model is asked to do:
 *   1. say something to a neighbor        (conversation)
 *   2. choose a focus for the day         (morning plan)
 *   3. write a short diary entry          (nightly reflection)
 *
 * Pure functions: world in, text out. No network here. The model's answers come
 * back as untrusted JSON; `setPlan`, `recordSaid` and `addReflection` in the engine
 * validate them, so a parser here only picks out the fields to hand over.
 *
 * Prompts must fit the 2048-token context the model runs with, leaving room for the
 * reply. Tokens are estimated at 4 characters each (a rough rule for English).
 */

import {
  CAST,
  FOCUS_KINDS,
  PLACES,
  VILLAGER_IDS,
  formatClock,
  type PlaceId,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'
import { observe, type Observation } from './brain.ts'

export interface Prompt {
  system: string
  user: string
}

/** The model runs with a 2048-token window; keep prompts well under it. */
export const PROMPT_BUDGET_TOKENS = 1200

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

export function promptTokens(prompt: Prompt): number {
  return estimateTokens(prompt.system) + estimateTokens(prompt.user)
}

const RECENT_MEMORIES = 3

function placeName(id: PlaceId | 'traveling'): string {
  return id === 'traveling' ? 'on the road' : PLACES[id].name
}

/** Who they are, in the villager's own voice. Same for all three prompt kinds. */
function persona(obs: Observation): string {
  const { cast } = obs.self
  return (
    `You are ${cast.name} the ${cast.species}, the ${cast.role} on a floating island called Isla Nube. ` +
    `Personality: ${cast.personality} Quirks: ${cast.quirks.join('; ')}. ` +
    `Secret goal: ${cast.secretGoal.description}`
  )
}

/** The villager's situation as plain sentences. */
function situation(world: WorldState, obs: Observation): string {
  const { self } = obs
  const n = self.needs
  const inv = self.inventory
  const lines = [
    `It is ${formatClock(obs.clock)}. You are at ${placeName(self.location)}.`,
    `Needs (0-100): food ${Math.round(n.food)}, warmth ${Math.round(n.warmth)}, happiness ${Math.round(n.happiness)}, energy ${Math.round(n.energy)}.`,
    `You carry: ${inv.food} food, ${inv.wood} wood, ${inv.stone} stone, ${inv.shells} shells.`,
  ]
  if (obs.events.length > 0) lines.push(`Happening on the island: ${obs.events.join(', ')}.`)

  const memories = world.minds[self.id].memories.slice(-RECENT_MEMORIES)
  if (memories.length > 0) lines.push(`From your diary: ${memories.map((m) => m.text).join(' | ')}`)
  return lines.join('\n')
}

function feelingWord(liking: number): string {
  if (liking >= 60) return 'a close friend'
  if (liking >= 25) return 'a friend'
  if (liking > -25) return 'an acquaintance'
  if (liking > -60) return 'someone you dislike'
  return 'a rival'
}

/** What `from` says to a neighbor `to`. Reply shape: { say, thought }. */
export function conversationPrompt(world: WorldState, from: VillagerId, to: VillagerId): Prompt {
  const obs = observe(world, from)
  const other = obs.companions.find((c) => c.id === to)
  const name = (id: VillagerId): string => CAST[id].name
  const liking = world.relationships[from][to] ?? 0
  const system =
    `${persona(obs)} ` +
    'Reply with one JSON object and nothing else, with exactly these keys: ' +
    '"say" (one or two short sentences you say out loud, in character), ' +
    '"thought" (one short sentence about what you really think). ' +
    'Only talk about things that exist on the island. Never promise resources you do not have.'
  const user =
    `${situation(world, obs)}\n` +
    `You are talking with ${name(to)}, ${feelingWord(liking)}.` +
    (other
      ? ` They carry ${other.inventory.food} food and look ${other.food < 35 ? 'hungry' : 'well'}.`
      : '') +
    `\nWhat do you say to ${name(to)}?`
  return { system, user }
}

/** The morning plan. Reply shape: { focus, target, why }. */
export function planPrompt(world: WorldState, id: VillagerId): Prompt {
  const obs = observe(world, id)
  const names = VILLAGER_IDS.filter((o) => o !== id).map((o) => CAST[o].name)
  const system =
    `${persona(obs)} ` +
    'Reply with one JSON object and nothing else, with exactly these keys: ' +
    `"focus" (one of: ${FOCUS_KINDS.join(', ')}), ` +
    `"target" (one of: ${names.join(', ')}, or null), ` +
    '"why" (one short sentence about why this is your focus today).'
  const where = VILLAGER_IDS.filter((o) => o !== id)
    .map((o) => `${CAST[o].name} is ${placeName(obs.whereabouts[o])}`)
    .join('; ')
  const user =
    `${situation(world, obs)}\n` +
    `The village stockpile holds ${obs.village.stockpile.food} food and ${obs.village.stockpile.wood} wood; ` +
    `${obs.village.houses} houses stand and ${obs.village.homeless} villagers have no home.\n` +
    `${where}.\n` +
    'What is your focus for today?'
  return { system, user }
}

/**
 * The nightly diary. `events` are plain sentences about the day, prepared by the
 * caller from the log. Reply shape: { reflection }.
 */
export function reflectionPrompt(world: WorldState, id: VillagerId, events: string[]): Prompt {
  const obs = observe(world, id)
  const system =
    `${persona(obs)} ` +
    'Reply with one JSON object and nothing else, with exactly one key: ' +
    '"reflection" (two short sentences in your own voice: what mattered today, and what you will remember about whom).'
  const today = events.length > 0 ? events.slice(-12).join('\n') : 'Nothing much happened.'
  const user = `${situation(world, obs)}\nToday:\n${today}\nWrite your diary entry.`
  return { system, user }
}

// ---- Parsers: pick fields out of untrusted JSON. The engine validates the values. ----

export function parseConversation(value: Record<string, unknown>): {
  say: unknown
  thought: unknown
} {
  return { say: value.say, thought: value.thought }
}

/** Models answer "Tavi" or "TAVI"; the engine wants the id "tavi". Anything else passes through. */
function lower(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toLowerCase() : value
}

/** The shape `setPlan` expects. */
export function parsePlan(value: Record<string, unknown>): Record<string, unknown> {
  return { focus: lower(value.focus), target: lower(value.target), why: value.why }
}

/** The text `addReflection` expects. */
export function parseReflection(value: Record<string, unknown>): unknown {
  return value.reflection
}
