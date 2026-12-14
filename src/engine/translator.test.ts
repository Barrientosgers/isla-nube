import { describe, expect, it } from 'vitest'

import { fastForward } from '../brains/runner.ts'
import { createSave, parseSave } from '../storage/save-format.ts'
import { setLanguage, type Concept } from './language.ts'
import { DECODED_AT, emptyTranslator, hear, readings } from './translator.ts'
import { createWorld, type WorldState } from './world.ts'

/** The answer key, for scoring only: every form the island has used, and its meaning. */
function answers(world: WorldState): Map<string, Concept> {
  return new Map(
    Object.entries(world.language.words).flatMap(([concept, word]) =>
      word.forms.map((form) => [form, concept as Concept] as const),
    ),
  )
}

function island(seed: number, days: number): WorldState {
  const world = createWorld(seed)
  setLanguage(world, true)
  fastForward(world, 24 * days)
  return world
}

describe('learning words', () => {
  it('ties a word to what keeps being there when it is said', () => {
    const translator = emptyTranslator()
    for (let i = 0; i < 6; i++) hear(translator, 'Mopa tili.', ['storm', 'village'])
    for (let i = 0; i < 6; i++) hear(translator, 'Tili.', ['village'])
    const storm = readings(translator).find((r) => r.word === 'mopa')
    expect(storm?.meaning).toBe('storm')
    expect(storm!.confidence).toBeGreaterThan(DECODED_AT)
  })

  it('cannot tell when a word has been heard once, or anywhere', () => {
    const translator = emptyTranslator()
    hear(translator, 'Mopa.', ['storm'])
    hear(translator, 'Tili.', ['village'])
    expect(readings(translator).every((r) => r.meaning === null)).toBe(true)
  })

  it('follows a word that has worn shorter', () => {
    const translator = emptyTranslator()
    for (let i = 0; i < 5; i++) hear(translator, 'Riko.', ['hello'])
    hear(translator, 'Rik.', ['hello'])
    expect(Object.keys(translator.words)).toEqual(['rik'])
    expect(translator.words.rik).toMatchObject({ times: 6, earlier: ['riko'] })
  })
})

describe('on a real island', () => {
  it('learns without ever seeing the dictionary', () => {
    const world = island(42, 14)
    const before = readings(world.translator)
    world.language.words = {}
    expect(readings(world.translator)).toEqual(before)
  })

  it('gets most of its guesses right after four weeks, and admits what it cannot decode', () => {
    const world = island(42, 28)
    const key = answers(world)
    const all = readings(world.translator)
    const guessed = all.filter((r) => r.meaning !== null)
    const right = guessed.filter((r) => key.get(r.word) === r.meaning)
    expect(guessed.length).toBeGreaterThanOrEqual(5)
    expect(right.length / guessed.length).toBeGreaterThan(0.6)
    expect(guessed.length).toBeLessThan(all.length)
  })

  it('keeps what it has heard through a save and load', () => {
    const world = island(42, 10)
    const save = createSave(world, { speed: 1 }, 0)
    const parsed = parseSave(JSON.parse(JSON.stringify(save)) as unknown)
    expect(parsed.ok && parsed.save.world.translator).toEqual(world.translator)
  })
})
