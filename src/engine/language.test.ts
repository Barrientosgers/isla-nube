import { describe, expect, it } from 'vitest'

import { createSave, parseSave } from '../storage/save-format.ts'
import { compactLog } from './compact.ts'
import { triggerEvent } from './events.ts'
import { coin, CONCEPTS, MIN_LETTERS, setLanguage, USES_PER_CHANGE, useWord } from './language.ts'
import { performMiracle } from './miracles.ts'
import { step } from './step.ts'
import { CALM, runHours, testWorld } from './test-utils.ts'
import { createWorld } from './world.ts'

describe('coining words', () => {
  it('gives an island the same words every time, and another island different ones', () => {
    const a = createWorld(7)
    const b = createWorld(7)
    coin(b, 'storm')
    expect(coin(a, 'food')).toBe(coin(b, 'food'))
    expect(coin(createWorld(8), 'food')).not.toBe(coin(a, 'food'))
  })

  it('never gives two meanings the same word', () => {
    const world = testWorld()
    world.faith.lastActTick = 0
    const words = CONCEPTS.map((concept) => coin(world, concept))
    expect(new Set(words).size).toBe(CONCEPTS.length)
  })

  it('has no word for the Creator until the Creator has acted', () => {
    const world = testWorld()
    expect(coin(world, 'creator')).toBeNull()
    triggerEvent(world, 'drought', undefined, true)
    performMiracle(world, 'rain')
    expect(coin(world, 'creator')).not.toBeNull()
    expect(world.log.at(-1)).toMatchObject({ type: 'word-coined', owner: true })
  })

  it('names what happens, but only while the switch is on', () => {
    const quiet = testWorld()
    triggerEvent(quiet, 'storm')
    step(quiet, {}, CALM)
    expect(quiet.language.words).toEqual({})

    const world = testWorld()
    setLanguage(world, true)
    triggerEvent(world, 'storm')
    step(world, {}, CALM)
    expect(world.language.words.storm?.forms).toHaveLength(1)
  })
})

describe('words changing', () => {
  it('wears a much-used word shorter and keeps the older forms', () => {
    const world = testWorld()
    const first = useWord(world, 'food')!
    for (let i = 1; i < USES_PER_CHANGE; i++) useWord(world, 'food')
    const word = world.language.words.food!
    expect(word.forms[0]).toBe(first)
    expect(word.forms[1].length).toBeLessThan(first.length)
    for (let i = 0; i < USES_PER_CHANGE * 10; i++) useWord(world, 'food')
    expect(word.forms.at(-1)!.length).toBeGreaterThanOrEqual(MIN_LETTERS)
  })
})

describe('the language and the island', () => {
  it('leaves the island exactly as it would have been', () => {
    const plain = createWorld(42)
    const spoken = createWorld(42)
    setLanguage(spoken, true)
    runHours(plain, 24 * 10, () => ({}), {})
    runHours(spoken, 24 * 10, () => ({}), {})
    expect(spoken.villagers).toEqual(plain.villagers)
    expect(spoken.rng).toEqual(plain.rng)
    expect(Object.keys(spoken.language.words).length).toBeGreaterThan(0)
  })

  it('survives a save and load, and coinings are never trimmed', () => {
    const world = testWorld()
    setLanguage(world, true)
    coin(world, 'food')
    const save = createSave(world, { speed: 1 }, 0)
    const parsed = parseSave(JSON.parse(JSON.stringify(save)) as unknown)
    expect(parsed.ok && parsed.save.world.language).toEqual(world.language)
    world.tick += 24 * 30
    expect(compactLog(world).some((e) => e.type === 'word-coined')).toBe(true)
  })

  it('upgrades a version 5 save, and refuses a damaged language', () => {
    const save = createSave(testWorld(), { speed: 1 }, 0)
    const { language: _, ...world } = save.world
    const parsed = parseSave({ ...save, version: 5, world: { ...world, version: 5 } })
    expect(parsed.ok && parsed.save.world.language).toEqual({ on: false, words: {} })

    save.world.language.words.food = { forms: ['<b>'], uses: 0, coinedTick: 0 }
    expect(parseSave(save)).toMatchObject({ ok: false, reason: 'bad world: language' })
  })
})
