import { describe, expect, it } from 'vitest'

import { CONCEPTS, setLanguage } from './language.ts'
import { PLACE_IDS } from './places.ts'
import { recordSaid } from './minds.ts'
import { contextOf, meaningOf, SPEAK_EVERY_HOURS } from './speech.ts'
import { step } from './step.ts'
import { CALM, put, runHours, testWorld } from './test-utils.ts'
import { answerVisitor, arriveVisitor } from './visitor.ts'
import { createWorld, type WorldState } from './world.ts'

function speaking(): WorldState {
  const world = testWorld()
  setLanguage(world, true)
  return world
}

const chat = (world: WorldState) => step(world, { mei: { type: 'talk', with: 'coco' } }, CALM)

describe('reading the meaning of an English line', () => {
  it('keeps the order things come up in', () => {
    expect(meaningOf('Hello Coco, the storm ate my berries.')).toEqual([
      'hello',
      'coco',
      'storm',
      'me',
      'food',
    ])
    expect(meaningOf('Hmm.')).toEqual([])
  })
})

describe('speaking', () => {
  it('turns a model’s line into island words, keeping what could be seen', () => {
    const world = speaking()
    recordSaid(world, 'mei', 'coco', 'Are you hungry, Coco?')
    const said = world.log.at(-1)
    expect(said).toMatchObject({ type: 'said', text: 'Are you hungry, Coco?' })
    const island = said?.type === 'said' ? said.island! : ''
    expect(island.endsWith('?')).toBe(true)
    expect(island.toLowerCase()).toContain(world.language.words.hungry!.forms[0])
    expect(said?.type === 'said' && said.context).toContain('coco')
  })

  it('stays silent in island words while the switch is off', () => {
    const world = testWorld()
    recordSaid(world, 'mei', 'coco', 'Hello!')
    chat(world)
    expect(world.log.some((e) => e.type === 'spoke')).toBe(false)
    expect(world.language.words).toEqual({})
  })

  it('has villagers on rules speak when they chat, but not every hour', () => {
    const world = speaking()
    put(world, 'mei', 'village')
    put(world, 'coco', 'village')
    for (let i = 0; i < SPEAK_EVERY_HOURS; i++) chat(world)
    const spoken = world.log.filter((e) => e.type === 'spoke')
    expect(spoken).toHaveLength(1)
    expect(spoken[0]).toMatchObject({ from: 'mei', to: 'coco' })
    chat(world)
    expect(world.log.filter((e) => e.type === 'spoke')).toHaveLength(2)
  })

  it('has them speak on walking up to someone', () => {
    const world = speaking()
    put(world, 'mei', 'forest')
    put(world, 'coco', 'village')
    step(world, { mei: { type: 'move', to: 'village' } }, CALM)
    while (world.villagers.mei.travel) step(world, {}, CALM)
    expect(world.log.some((e) => e.type === 'spoke' && e.from === 'mei')).toBe(true)
  })

  it('has a word for every place someone can speak from', () => {
    const world = speaking()
    for (const place of PLACE_IDS) {
      put(world, 'mei', place)
      expect(CONCEPTS).toContain(contextOf(world, 'mei', 'coco')[0])
    }
  })

  it('greets only the first time in a day', () => {
    const world = speaking()
    expect(contextOf(world, 'mei', 'coco')).toContain('hello')
    recordSaid(world, 'mei', 'coco', 'Hello!')
    expect(contextOf(world, 'mei', 'coco')).not.toContain('hello')
  })

  it('answers the newcomer in island words too', () => {
    const world = speaking()
    arriveVisitor(world, 'Pip', 'otter')
    answerVisitor(world, 'mei', 'Welcome, friend!')
    const answer = world.log.at(-1)
    expect(answer?.type === 'visitor-answered' && answer.island).toMatch(/^[A-Z][a-z ]+!$/)
  })

  it('leaves the island as it would have been', () => {
    const plain = createWorld(42)
    const spoken = createWorld(42)
    setLanguage(spoken, true)
    runHours(plain, 24 * 10, () => ({}), {})
    runHours(spoken, 24 * 10, () => ({}), {})
    expect(spoken.villagers).toEqual(plain.villagers)
    expect(spoken.rng).toEqual(plain.rng)
  })
})
