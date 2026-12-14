/** How island words are shown: with whatever the Translator has worked out. */

import {
  CAST,
  VILLAGER_IDS,
  readings,
  type Concept,
  type Translator,
  type VillagerId,
} from '../engine/index.ts'

const PLAIN: Partial<Record<Concept, string>> = {
  glow: 'glowing stones',
  fields: 'berry fields',
  creator: 'the Creator',
}

export function meaningLabel(concept: Concept): string {
  if ((VILLAGER_IDS as readonly string[]).includes(concept)) return CAST[concept as VillagerId].name
  return PLAIN[concept] ?? concept
}

/** Every form the Translator can read, old ones included, with its meaning. */
export function glossary(translator: Translator): Map<string, string> {
  const known = new Map<string, string>()
  for (const reading of readings(translator)) {
    if (!reading.meaning) continue
    for (const form of [reading.word, ...reading.earlier])
      known.set(form, meaningLabel(reading.meaning))
  }
  return known
}

/** A line word by word, with "?" for what cannot be decoded yet. */
export function gloss(line: string, known: ReadonlyMap<string, string>): string {
  return (line.toLowerCase().match(/[a-z]+/g) ?? []).map((w) => known.get(w) ?? '?').join(' · ')
}
