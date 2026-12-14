/**
 * Saying things in the island's language.
 *
 * A villager's meaning is a short list of concepts. With the local model it is
 * read out of the line the model wrote; with rules it comes from what is around
 * them. Each entry also keeps the `context`: what anyone standing there could
 * see. That, and never the meaning, is what the Translator learns from.
 *
 * Nothing here uses the world's random number generator.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import { isEventActive } from './events.ts'
import { CONCEPTS, isSacredWord, useWord, type Concept } from './language.ts'
import { record, type LogEntry } from './log.ts'
import type { PlaceId } from './places.ts'
import { HOURS_PER_DAY } from './time.ts'
import { hear } from './translator.ts'
import { isAvailable, type WorldState } from './world.ts'

export const MAX_WORDS = 6
/** A villager on rules says at most one thing in this many hours. */
export const SPEAK_EVERY_HOURS = 3

export interface Spoken {
  /** The line in the island's words, as a sentence. */
  island: string
  /** What could be seen at the time. */
  context: Concept[]
}

const PLACE_WORD: Record<PlaceId, Concept> = {
  village: 'village',
  forest: 'forest',
  river: 'river',
  'berry-fields': 'fields',
  quarry: 'quarry',
  shipwreck: 'shipwreck',
  workshop: 'workshop',
  'pico-nube': 'mountain',
}

/** What each of them brings up whatever is going on. */
const FAVORITE: Record<VillagerId, Concept> = {
  bruno: 'house',
  luma: 'mountain',
  tavi: 'shells',
  mei: 'food',
  coco: 'festival',
  gizmo: 'invent',
}

/** English words that give a meaning away, in lines written by the model. */
const HINTS: Record<Concept, string> = {
  bruno: 'bruno',
  luma: 'luma',
  tavi: 'tavi',
  mei: 'mei',
  coco: 'coco',
  gizmo: 'gizmo',
  hello: 'hello|hi|hey|welcome|greetings',
  thanks: 'thanks?|thankful|grateful',
  friend: 'friends?',
  me: 'i|me|my|we|our',
  you: 'you|your',
  yes: 'yes|sure|of course|indeed',
  no: "no|not|never|don't|can't",
  good: 'good|great|nice|lovely|happy|wonderful|glad',
  bad: 'bad|sad|worried|afraid|sorry|terrible',
  food: 'food|berr(y|ies)|eat|meal|harvest|seeds?',
  hungry: 'hungry|hunger|starving',
  fish: 'fish(ing)?',
  wood: 'wood|logs?|planks?|trees?',
  stone: 'stones?|rocks?',
  shells: 'shells?',
  fire: 'fire|flames?',
  house: 'house|home|roof',
  cold: 'cold|winter|freezing',
  warm: 'warm(th)?|summer',
  sleep: 'sleep|rest|tired|dreams?',
  storm: 'storm|wind|thunder',
  drought: 'drought|dry',
  rain: 'rain',
  glow: 'glow(ing)?',
  stranger: 'stranger|newcomer|traveler',
  build: 'build(ing)?',
  gather: 'gather(ing)?|pick(ing)?|collect(ing)?',
  trade: 'trade|deal|swap',
  sing: 'sing|song|music|tune|perform(ance)?',
  festival: 'festival|celebrat\\w*|party|dance',
  explore: 'explore|adventure',
  invent: 'invent\\w*|machine|gadget',
  village: 'village',
  forest: 'forest|woods',
  river: 'river|stream|water',
  fields: 'fields?|bushes',
  quarry: 'quarry',
  shipwreck: 'shipwreck|wreck',
  workshop: 'workshop',
  mountain: 'mountain|summit|peak|pico nube',
  creator: 'creator',
  pray: 'pray(er|ers|ing)?|church|shrine',
  miracle: 'miracles?',
}

const PATTERNS = CONCEPTS.map(
  (concept) => [concept, new RegExp(`\\b(?:${HINTS[concept]})\\b`, 'i')] as const,
)

/** The meanings in a line of English, in the order they come up. */
export function meaningOf(text: string): Concept[] {
  return PATTERNS.map(([concept, pattern]) => ({ concept, at: text.search(pattern) }))
    .filter((found) => found.at >= 0)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_WORDS)
    .map((found) => found.concept)
}

/** Whether these two have already exchanged words today. */
function metToday(world: WorldState, a: VillagerId, b: VillagerId): boolean {
  const since = world.tick - (world.tick % HOURS_PER_DAY)
  for (let i = world.log.length - 1; i >= 0 && world.log[i].tick >= since; i--) {
    const e = world.log[i]
    if (e.type !== 'spoke' && !(e.type === 'said' && e.island)) continue
    if ((e.from === a && e.to === b) || (e.from === b && e.to === a)) return true
  }
  return false
}

/** What anyone standing by could notice as `from` speaks. `to` null: the newcomer. */
export function contextOf(world: WorldState, from: VillagerId, to: VillagerId | null): Concept[] {
  const v = world.villagers[from]
  const seen: Concept[] = [PLACE_WORD[v.location]]
  if (to) {
    seen.push(to)
    if (!metToday(world, from, to)) seen.push('hello')
  }
  if (v.needs.food < 35) seen.push('hungry')
  if (v.needs.warmth < 35) seen.push('cold')
  if (v.needs.energy < 30) seen.push('sleep')
  if (v.needs.happiness > 60) seen.push('good')
  if (v.needs.happiness < 35) seen.push('bad')
  if (isEventActive(world, 'storm')) seen.push('storm')
  if (isEventActive(world, 'drought')) seen.push('drought')
  if (isEventActive(world, 'glowing-stones')) seen.push('glow')
  if (isEventActive(world, 'stranger')) seen.push('stranger')
  if (v.location === 'village' && world.fireLit) seen.push('fire')
  if (world.structures.some((s) => !s.complete && s.kind === 'house')) seen.push('house', 'build')
  for (const kind of ['food', 'wood', 'stone', 'shells'] as const)
    if (v.inventory[kind] >= 3) seen.push(kind)
  const recent = world.tick - HOURS_PER_DAY
  if (world.log.some((e) => e.tick > recent && e.type === 'miracle')) seen.push('miracle')
  return seen
}

/**
 * Put a meaning into island words, or null if the switch is off or there is
 * nothing to say. `end` is the sentence's last mark.
 */
export function putIntoWords(
  world: WorldState,
  meaning: readonly Concept[],
  context: Concept[],
  end = '.',
): Spoken | null {
  if (!world.language.on) return null
  const words = meaning.flatMap((concept) => useWord(world, concept) ?? [])
  if (words.length === 0) return null
  const line = words.join(' ')
  // Every line put into words is said aloud, so the Translator hears it.
  hear(world.translator, line, context)
  return { island: line[0].toUpperCase() + line.slice(1) + end, context }
}

/** The island-words version of a line the model or a fixed reply wrote in English. */
export function translate(
  world: WorldState,
  from: VillagerId,
  to: VillagerId | null,
  text: string,
): Spoken | Record<string, never> {
  if (!world.language.on) return {}
  const context = contextOf(world, from, to)
  const meaning = meaningOf(text)
  const end = /[!?]/.exec(text.at(-1) ?? '')?.[0] ?? '.'
  return putIntoWords(world, meaning.length ? meaning : ['good'], context, end) ?? {}
}

/** A number that differs by island, hour and speaker, to vary what rules say. */
function turn(world: WorldState, from: VillagerId): number {
  return (world.seed + world.tick * 31 + VILLAGER_IDS.indexOf(from) * 7) >>> 0
}

/** What a villager on rules has to say, from what is around them. */
function ruleMeaning(world: WorldState, from: VillagerId, context: Concept[]): Concept[] {
  const [, ...around] = context
  const names = around.filter((c) => (VILLAGER_IDS as readonly string[]).includes(c))
  const greeting: Concept[] = around.includes('hello') ? ['hello', ...names] : []
  const topics = around.filter((c) => c !== 'hello' && !names.includes(c))
  const n = turn(world, from)
  // Now and then they talk of what they care about, which nothing around them shows.
  if (topics.length === 0 || n % 4 === 0) return [...greeting, FAVORITE[from]]
  const first = topics[n % topics.length]
  const second = n % 3 === 0 ? context[0] : topics[(n + 1) % topics.length]
  return [...greeting, ...new Set([first, second])]
}

function lately(world: WorldState, from: VillagerId): boolean {
  const since = world.tick - SPEAK_EVERY_HOURS
  for (let i = world.log.length - 1; i >= 0 && world.log[i].tick > since; i--) {
    const e = world.log[i]
    if (e.type === 'spoke' && e.from === from) return true
  }
  return false
}

/** Who spoke to whom in this entry, and what the moment itself adds. */
function occasionIn(
  world: WorldState,
  entry: LogEntry,
): { from: VillagerId; to: VillagerId; extra: Concept[] } | null {
  // Walking up to someone is reason enough to say something.
  if (entry.type === 'arrived') {
    const from = entry.villager
    const to = VILLAGER_IDS.find(
      (id) =>
        id !== from &&
        isAvailable(world.villagers[id]) &&
        world.villagers[id].location === entry.place,
    )
    return to ? { from, to, extra: [] } : null
  }
  if (entry.type === 'action' && entry.action.type === 'talk')
    return { from: entry.villager, to: entry.action.with, extra: [] }
  if (entry.type === 'trade') return { from: entry.from, to: entry.to, extra: ['trade', 'thanks'] }
  if (entry.type === 'performance' && entry.audience[0]) {
    const extra: Concept[] = entry.festival ? ['festival', 'sing'] : ['sing']
    return { from: entry.by, to: entry.audience[0], extra }
  }
  return null
}

/** After an hour: those who met, chatted, traded or performed say something about it. */
export function speakFromEvents(world: WorldState, entries: readonly LogEntry[]): void {
  if (!world.language.on) return
  for (const entry of entries) {
    const moment = occasionIn(world, entry)
    if (!moment) continue
    const { from, to, extra } = moment
    if (!isAvailable(world.villagers[from]) || lately(world, from)) continue
    const context = [...new Set([...contextOf(world, from, to), ...extra])]
    const spoken = putIntoWords(world, ruleMeaning(world, from, context), context)
    if (!spoken) continue
    const sacred = world.revelation !== null || context.some(isSacredWord)
    record(world, { type: 'spoke', from, to, ...spoken }, sacred)
  }
}
