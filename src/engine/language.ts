/**
 * The island's own language.
 *
 * Code makes it, not the AI: a small model cannot invent a language and use it
 * consistently. A word is a meaning from a fixed list (food, storm, a friend's
 * name...) paired with invented syllables. It is coined when that thing first
 * matters, and a much-used word wears shorter with time.
 *
 * Words come from their own random generator, seeded by the island and the
 * meaning, so the island itself runs exactly as it would without them.
 */

import { VILLAGER_IDS } from './cast.ts'
import { record, type LogEntry } from './log.ts'
import { pick, randInt, seedRng } from './rng.ts'
import type { WorldState } from './world.ts'

/** Everything the island can have a word for. */
export const CONCEPTS = [
  ...VILLAGER_IDS,
  'hello',
  'thanks',
  'friend',
  'me',
  'you',
  'yes',
  'no',
  'good',
  'bad',
  'food',
  'hungry',
  'fish',
  'wood',
  'stone',
  'shells',
  'fire',
  'house',
  'cold',
  'warm',
  'sleep',
  'storm',
  'drought',
  'rain',
  'glow',
  'stranger',
  'build',
  'gather',
  'trade',
  'sing',
  'festival',
  'explore',
  'invent',
  'village',
  'forest',
  'river',
  'fields',
  'quarry',
  'shipwreck',
  'workshop',
  'mountain',
  'creator',
  'pray',
  'miracle',
] as const

export type Concept = (typeof CONCEPTS)[number]

/** Meanings nobody has any use for until the Creator has acted. */
const SACRED: readonly Concept[] = ['creator', 'pray', 'miracle']

export interface Word {
  /** How it has been said, oldest first. The last one is current. */
  forms: string[]
  uses: number
  coinedTick: number
}

export interface Language {
  /** The owner's or visitor's switch for this island. */
  on: boolean
  words: Partial<Record<Concept, Word>>
}

/** A word wears shorter after every this many uses, down to MIN_LETTERS. */
export const USES_PER_CHANGE = 25
export const MIN_LETTERS = 3
export const MAX_FORMS = 6

const ONSETS = ['b', 'd', 'f', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z'] as const
const VOWELS = ['a', 'e', 'i', 'o', 'u'] as const
const ENDINGS = ['', '', 'n', 'l', 'm'] as const

export const emptyLanguage = (): Language => ({ on: false, words: {} })

export function setLanguage(world: WorldState, on: boolean): void {
  world.language.on = on
}

/** A number from a meaning, so each gets its own sequence on every island. */
function hash(text: string): number {
  let h = 2166136261
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h >>> 0
}

/** Two or three syllables no other current or past word on the island uses. */
function invent(world: WorldState, concept: Concept): string {
  const rng = seedRng((world.seed ^ hash(concept)) >>> 0)
  const taken = new Set(Object.values(world.language.words).flatMap((w) => w.forms))
  for (;;) {
    let word = ''
    const syllables = randInt(rng, 2, 3)
    for (let i = 0; i < syllables; i++) word += pick(rng, ONSETS) + pick(rng, VOWELS)
    word += pick(rng, ENDINGS)
    if (!taken.has(word)) return word
  }
}

/** Whether the island could have a word for this yet. */
function canName(world: WorldState, concept: Concept): boolean {
  return !SACRED.includes(concept) || world.faith.lastActTick !== null || world.revelation !== null
}

export const isSacredWord = (concept: Concept): boolean => SACRED.includes(concept)

/** The current word for a meaning, coined now if there is none. Null if not yet possible. */
export function coin(world: WorldState, concept: Concept): string | null {
  const known = world.language.words[concept]
  if (known) return known.forms[known.forms.length - 1]
  if (!canName(world, concept)) return null
  const word = invent(world, concept)
  world.language.words[concept] = { forms: [word], uses: 0, coinedTick: world.tick }
  record(world, { type: 'word-coined', concept, word }, SACRED.includes(concept))
  return word
}

/** The last syllable wears away, or just the last letter of a short word. */
function shorten(word: string, taken: ReadonlySet<string>): string | null {
  for (const cut of [2, 1]) {
    const shorter = word.slice(0, -cut)
    if (shorter.length >= MIN_LETTERS && !taken.has(shorter)) return shorter
  }
  return null
}

/** Say a word: returns the form to use now, and lets much use wear it down. */
export function useWord(world: WorldState, concept: Concept): string | null {
  const said = coin(world, concept)
  const word = world.language.words[concept]
  if (!said || !word) return null
  word.uses += 1
  if (word.uses % USES_PER_CHANGE !== 0 || word.forms.length >= MAX_FORMS) return said
  const taken = new Set(Object.values(world.language.words).flatMap((w) => w.forms))
  const shorter = shorten(said, taken)
  if (shorter) {
    word.forms.push(shorter)
    record(
      world,
      { type: 'word-changed', concept, from: said, to: shorter },
      SACRED.includes(concept),
    )
  }
  return said
}

/** What something that happened gives the island a reason to name. */
function conceptsIn(entry: LogEntry): Concept[] {
  switch (entry.type) {
    case 'event-started':
      return [entry.event === 'glowing-stones' ? 'glow' : entry.event]
    case 'structure-started':
      if (entry.kind === 'house' || entry.kind === 'fire') return [entry.kind, 'build']
      return ['pray', 'build']
    case 'performance':
      return entry.festival ? ['sing', 'festival'] : ['sing']
    case 'trade':
      return ['trade']
    case 'invention':
      return ['invent']
    case 'summit-reached':
      return ['mountain']
    case 'collapsed':
      if (entry.cause === 'exhaustion') return ['sleep']
      return [entry.cause === 'hunger' ? 'hungry' : 'cold']
    case 'miracle':
      return entry.miracle === 'rain' ? ['miracle', 'rain'] : ['miracle']
    default:
      return []
  }
}

/** Coin words for what has happened since `fromTick`. Called by step() while the switch is on. */
export function coinFromEvents(world: WorldState, fromTick: number): void {
  if (!world.language.on) return
  const recent: LogEntry[] = []
  for (let i = world.log.length - 1; i >= 0 && world.log[i].tick >= fromTick; i--)
    recent.push(world.log[i])
  for (const entry of recent.reverse())
    for (const concept of conceptsIn(entry)) coin(world, concept)
}
