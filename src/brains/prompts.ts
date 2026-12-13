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
  RESOURCE_KINDS,
  VILLAGER_IDS,
  formatClock,
  type Inventory,
  type PlaceId,
  type VillagerId,
  type WorldState,
  recallableMemories,
  freshPrayer,
  isBeliever,
  priest,
  activeCommandment,
  obeyedCommandment,
  COMMANDMENTS,
  PROPHECIES,
  namedIn,
  visitorTalk,
  HOURS_PER_DAY,
  WHISPER_DROP,
  WHISPER_TRACE_DAYS,
  type Whisper,
} from '../engine/index.ts'
import { observe, type Observation } from './brain.ts'
import { creatorView, doubtView, revealedView } from './creator-talk.ts'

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
const RECENT_WHISPERS = 2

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

/**
 * The villager's situation as plain sentences. The diary entry prompt asks for
 * `brief`: with their stats and old diary in front of them, measured runs showed the model
 * quoting numbers ("64 food points") and copying last night's entry.
 */
function situation(world: WorldState, obs: Observation, detail: 'full' | 'brief' = 'full'): string {
  const { self } = obs
  const lines = [`It is ${formatClock(obs.clock)}. You are at ${placeName(self.location)}.`]
  const told = revealedView(world, self.id)
  if (told) lines.push(told)
  if (detail === 'brief') return [...lines, ...heard(world, self.id)].join('\n')

  const n = self.needs
  const inv = self.inventory
  lines.push(
    `Needs (0-100): food ${Math.round(n.food)}, warmth ${Math.round(n.warmth)}, happiness ${Math.round(n.happiness)}, energy ${Math.round(n.energy)}.`,
    `You carry: ${inv.food} food, ${inv.wood} wood, ${inv.stone} stone, ${inv.shells} shells.`,
  )
  if (obs.events.length > 0) lines.push(`Happening on the island: ${obs.events.join(', ')}.`)
  if (isBeliever(world, self.id)) lines.push('You believe in the unseen Creator.')
  if (priest(world) === self.id)
    lines.push("You are the priest of the island's church, and speak of the Creator.")
  const order = activeCommandment(world)
  if (order) {
    const heeds = obeyedCommandment(world, self.id) ? 'You mean to obey.' : 'You will not obey.'
    lines.push(`The Creator has commanded: "${COMMANDMENTS[order.kind]}" ${heeds}`)
  }
  for (const p of world.faith.prophecies)
    if (p.state === 'open')
      lines.push(`A voice all heard has foretold: "${PROPHECIES[p.kind].words}"`)

  const memories = recallableMemories(world, self.id).slice(-RECENT_MEMORIES)
  if (memories.length > 0) lines.push(`From your diary: ${memories.map((m) => m.text).join(' | ')}`)
  return [...lines, ...heard(world, self.id)].join('\n')
}

/** The recent whispers they have made up their mind about. */
function heard(world: WorldState, id: VillagerId): string[] {
  const since = world.tick - WHISPER_TRACE_DAYS * HOURS_PER_DAY
  return world.minds[id].whispers
    .filter((w) => w.tick > since && w.stance !== 'pending')
    .slice(-RECENT_WHISPERS)
    .map(
      (w) =>
        `You were told in secret: "${w.text}" ${w.stance === 'believed' ? 'You believe it.' : 'You doubt it.'}`,
    )
}

const NO_STATS = 'Never mention numbers, points or stats; speak like a person, not a game.'

function feelingWord(liking: number): string {
  if (liking >= 60) return 'a close friend'
  if (liking >= 25) return 'a friend'
  if (liking > -25) return 'an acquaintance'
  if (liking > -60) return 'someone you dislike'
  return 'a rival'
}

/** What is happening when someone speaks: a plain chat, a trade just made, or a performance. */
export type Occasion =
  | { kind: 'chat' }
  | { kind: 'trade'; gave: Partial<Inventory>; got: Partial<Inventory> }
  | { kind: 'performance'; festival: boolean }

const goods = (inventory: Partial<Inventory>): string =>
  RESOURCE_KINDS.filter((r) => (inventory[r] ?? 0) > 0)
    .map((r) => `${inventory[r]} ${r}`)
    .join(' and ') || 'nothing'

function occasionLine(occasion: Occasion, listener: string): string {
  switch (occasion.kind) {
    case 'chat':
      return ''
    case 'trade':
      return ` You just traded with ${listener}: you gave ${goods(occasion.gave)} and got ${goods(occasion.got)}.`
    case 'performance':
      return occasion.festival
        ? ` You are leading a festival and ${listener} is in the crowd.`
        : ` You are performing and ${listener} is listening.`
  }
}

/** What `from` says to a neighbor `to`. Reply shape: { say, thought }. */
export function conversationPrompt(
  world: WorldState,
  from: VillagerId,
  to: VillagerId,
  occasion: Occasion = { kind: 'chat' },
): Prompt {
  const obs = observe(world, from)
  const other = obs.companions.find((c) => c.id === to)
  const name = (id: VillagerId): string => CAST[id].name
  const liking = world.relationships[from][to] ?? 0
  const system =
    `${persona(obs)} ` +
    'Reply with one JSON object and nothing else, with exactly these keys: ' +
    '"say" (one or two short sentences you say out loud, in character), ' +
    '"thought" (one short sentence about what you really think). ' +
    `Only talk about things that exist on the island. Never promise resources you do not have. ${NO_STATS}`
  const user =
    `${situation(world, obs)}\n` +
    `You are talking with ${name(to)}, ${feelingWord(liking)}.` +
    (other
      ? ` They carry ${other.inventory.food} food and look ${other.food < 35 ? 'hungry' : 'well'}.`
      : '') +
    occasionLine(occasion, name(to)) +
    (occasion.kind === 'performance' && isBeliever(world, from)
      ? ' You may thank the Creator in your song.'
      : '') +
    `\nWhat do you say to ${name(to)}?`
  return { system, user }
}

/**
 * A plan for the day. Reply shape: { focus, target, why }. `when` is 'tomorrow' for plans
 * asked in the evening, so they are in place when the new day begins.
 */
export function planPrompt(
  world: WorldState,
  id: VillagerId,
  when: 'today' | 'tomorrow' = 'today',
): Prompt {
  const obs = observe(world, id)
  const others = VILLAGER_IDS.filter((o) => o !== id)
  const names = others.map((o) => CAST[o].name)
  const system =
    `${persona(obs)} ` +
    'Reply with one JSON object and nothing else, with exactly these keys: ' +
    `"focus" (one of: ${FOCUS_KINDS.join(', ')}), ` +
    `"target" (one of: ${names.join(', ')}, or null), ` +
    `"why" (one short sentence about why this is your focus ${when}). ` +
    'Choose the target who matters most for your plan, or null if nobody does; ' +
    'do not pick the same villager out of habit. ' +
    NO_STATS
  // Say how each neighbour feels about you and whether they look hungry, so the choice is grounded.
  const where = others
    .map((o) => {
      const liking = world.relationships[id][o] ?? 0
      const hungry = world.villagers[o].needs.food < 35 ? ', looks hungry' : ''
      return `${CAST[o].name} (${feelingWord(liking)}${hungry}) is ${placeName(obs.whereabouts[o])}`
    })
    .join('; ')
  const user =
    `${situation(world, obs)}\n` +
    `The village stockpile holds ${obs.village.stockpile.food} food and ${obs.village.stockpile.wood} wood; ` +
    `${obs.village.houses} houses stand and ${obs.village.homeless} villagers have no home.\n` +
    `${where}.\n` +
    `What is your focus for ${when}?`
  return { system, user }
}

/**
 * The nightly diary. `events` are plain sentences about the day, prepared by the
 * caller from the log. Reply shape: { reflection }.
 */
export function reflectionPrompt(world: WorldState, id: VillagerId, events: string[]): Prompt {
  const obs = observe(world, id)
  const prayer = freshPrayer(world, id)
  const system =
    `${persona(obs)} ` +
    'Reply with one JSON object and nothing else, with exactly ' +
    (prayer ? 'these keys: ' : 'one key: ') +
    '"reflection" (two short sentences in your own voice: what mattered today, and what you will remember about whom). ' +
    (prayer
      ? '"prayer" (one short sentence you pray to the unseen Creator, asking for what you need). '
      : '') +
    `Write only about what happened today, in fresh words. ${NO_STATS}`
  const today = events.length > 0 ? events.slice(-12).join('\n') : 'Nothing much happened.'
  const ask = prayer
    ? `You prayed tonight for ${prayer.need === 'calm' ? 'the storm to stop' : prayer.need}. Write your diary entry and your prayer.`
    : 'Write your diary entry.'
  const user = `${situation(world, obs, 'brief')}\nToday:\n${today}\n${ask}`
  return { system, user }
}

/**
 * How readily each villager believes. Measured with llama3.2:3b: without this the
 * model believed 2 of 30 whispers, and with one line for everybody 29 of 30.
 */
const TRUSTING = 'You usually trust what you hear, unless it speaks badly of a friend of yours.'
const TRUST: Partial<Record<VillagerId, string>> = {
  luma: 'You are a skeptic: you do not believe what you cannot check yourself.',
}

/** What to make of a whisper. Reply shape: { believe, tell, about }. */
export function whisperPrompt(world: WorldState, id: VillagerId, whisper: Whisper): Prompt {
  const obs = observe(world, id)
  const named = namedIn(whisper.text, id)
  const names = VILLAGER_IDS.filter((o) => o !== id && !named.includes(o)).map((o) => CAST[o].name)
  const system =
    `${persona(obs)} ` +
    'Reply with one JSON object and nothing else, with exactly these keys: ' +
    '"believe" (true or false), ' +
    `"tell" (one of: ${names.join(', ')}, to repeat it to them, or null to keep it to yourself), ` +
    '"about" (the villager this makes you think worse of, or null). ' +
    (TRUST[id] ?? TRUSTING)
  const source = whisper.from
    ? `${CAST[whisper.from].name} told you in private`
    : 'A voice you cannot see whispered to you'
  const feelings = named
    .map((o) => `To you, ${CAST[o].name} is ${feelingWord(world.relationships[id][o] ?? 0)}.`)
    .join(' ')
  const user = `${situation(world, obs)}\n${source}: "${whisper.text}"\n${feelings}\nWhat do you do with it?`
  return { system, user }
}

/** Earlier lines of this conversation the model is reminded of. */
const RECALLED_LINES = 4

/**
 * What a villager answers the newcomer. Reply shape: { say }. The prompt never
 * says who the newcomer really is, so no villager can give it away.
 */
export function visitorPrompt(world: WorldState, id: VillagerId, text: string): Prompt {
  const obs = observe(world, id)
  const name = world.visitor?.name ?? 'a stranger'
  const system =
    `${persona(obs)} ` +
    'Reply with one JSON object and nothing else, with exactly one key: ' +
    '"say" (one or two short sentences you say out loud, in character). ' +
    `Only talk about things that exist on the island. ${NO_STATS}`
  // The newcomer's latest line is the question itself, so it is not repeated as history.
  const earlier = visitorTalk(world, id)
    .slice(0, -1)
    .slice(-RECALLED_LINES)
    .map((line) => `${line.mine ? name : 'You'}: "${line.text}"`)
  const user = [
    situation(world, obs),
    world.revelation
      ? `${name} is talking with you.`
      : `${name}, a newcomer who washed ashore, is talking with you. You do not know them well.`,
    creatorView(world, id),
    ...[doubtView(world, id)].filter((line) => line !== null),
    ...earlier,
    `${name} says: "${text}"`,
    'What do you say back?',
  ].join('\n')
  return { system, user }
}

/** How things stand on the island, in one word the angel can speak to. */
export type Mood = 'quiet' | 'eventful' | 'troubled'

/**
 * The angel's greeting before a report. It is told only the mood, never the
 * facts: given them, the model got them wrong (it called a storm over while it
 * was still blowing). The facts are shown from the log instead.
 */
export function angelPrompt(mood: Mood): Prompt {
  const system =
    'You are an angel who watches over an island and reports to its Creator. ' +
    'Reply with one JSON object and nothing else, with exactly one key: ' +
    '"opening" (one short, warm sentence of greeting before your report). ' +
    'Do not mention any names, events, weather or numbers.'
  const user = `The days have been ${mood}. Write your greeting.`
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

/** "yes" and "true" from a model mean the same as true. */
function yesNo(value: unknown): unknown {
  const word = lower(value)
  if (word === 'true' || word === 'yes') return true
  return word === 'false' || word === 'no' ? false : value
}

/**
 * The shape `resolveWhisper` expects. A villager can only be thought worse of if
 * the whisper actually names them, whatever the model says.
 */
export function parseWhisper(
  value: Record<string, unknown>,
  id: VillagerId,
  whisper: string,
): Record<string, unknown> {
  const about = namedIn(whisper, id).find((o) => o === lower(value.about)) ?? null
  return { believe: yesNo(value.believe), tell: lower(value.tell), about, drop: WHISPER_DROP }
}
