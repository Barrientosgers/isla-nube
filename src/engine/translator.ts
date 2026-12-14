/**
 * The Translator: works out what the island's words mean by listening.
 *
 * It never sees the dictionary (`world.language.words`) or the English behind a
 * line. It gets only what anyone standing there would: the words, and what could
 * be seen at the time. A word heard again and again while something is in view,
 * more often than that thing is in view anyway, probably means it. This is
 * cross-situational learning, how a child picks up words.
 *
 * What it has heard is kept in the world as running counts, so it does not
 * forget when old lines are trimmed from the log.
 */

import type { Concept } from './language.ts'

export interface Heard {
  times: number
  /** How often each thing was in view while this word was said. */
  near: Partial<Record<Concept, number>>
  /** Forms this word had before it wore shorter. */
  earlier: string[]
}

export interface Translator {
  /** Lines heard in all. */
  lines: number
  /** How often each thing was in view, whatever was said. */
  seen: Partial<Record<Concept, number>>
  words: Record<string, Heard>
}

/** Below this confidence a word counts as not yet decoded. */
export const DECODED_AT = 0.3
/** Hearing a word this many times halves the doubt that comes from hearing it little. */
const DOUBT = 4

export const emptyTranslator = (): Translator => ({ lines: 0, seen: {}, words: {} })

/** An older form that `word` looks like a worn-down version of. */
function wornFrom(translator: Translator, word: string): string | undefined {
  return Object.keys(translator.words).find(
    (old) => old.length > word.length && old.length - word.length <= 2 && old.startsWith(word),
  )
}

/** Listen to one line. */
export function hear(translator: Translator, line: string, context: readonly Concept[]): void {
  translator.lines += 1
  const inView = new Set(context)
  for (const c of inView) translator.seen[c] = (translator.seen[c] ?? 0) + 1

  for (const word of new Set(line.toLowerCase().match(/[a-z]+/g) ?? [])) {
    if (!Object.hasOwn(translator.words, word)) {
      const old = wornFrom(translator, word)
      const before = old ? translator.words[old] : undefined
      translator.words[word] = before
        ? { ...before, earlier: [...before.earlier, old!] }
        : { times: 0, near: {}, earlier: [] }
      if (old) delete translator.words[old]
    }
    const heard = translator.words[word]
    heard.times += 1
    for (const c of inView) heard.near[c] = (heard.near[c] ?? 0) + 1
  }
}

export interface Reading {
  word: string
  /** The best guess, or null if it cannot tell yet. */
  meaning: Concept | null
  /** 0 to 1. */
  confidence: number
  times: number
  earlier: string[]
}

/**
 * The Translator's dictionary. The surest guesses are settled first and no two
 * words are given the same meaning, so one solved word helps with the next.
 */
export function readings(translator: Translator): Reading[] {
  const guesses: { word: string; meaning: Concept; confidence: number }[] = []
  for (const [word, heard] of Object.entries(translator.words)) {
    for (const [meaning, near] of Object.entries(heard.near) as [Concept, number][]) {
      const usual = (translator.seen[meaning] ?? 0) / translator.lines
      if (usual >= 1) continue
      // How much more often it is in view with this word than it is anyway.
      const lift = (near / heard.times - usual) / (1 - usual)
      const confidence = lift * (heard.times / (heard.times + DOUBT))
      if (confidence >= DECODED_AT) guesses.push({ word, meaning, confidence })
    }
  }
  guesses.sort((a, b) => b.confidence - a.confidence || a.word.localeCompare(b.word))

  const solved = new Map<string, { meaning: Concept; confidence: number }>()
  const taken = new Set<Concept>()
  for (const g of guesses) {
    if (solved.has(g.word) || taken.has(g.meaning)) continue
    solved.set(g.word, g)
    taken.add(g.meaning)
  }

  return Object.entries(translator.words)
    .map(([word, heard]) => ({
      word,
      meaning: solved.get(word)?.meaning ?? null,
      confidence: solved.get(word)?.confidence ?? 0,
      times: heard.times,
      earlier: [...heard.earlier],
    }))
    .sort((a, b) => b.confidence - a.confidence || b.times - a.times)
}
