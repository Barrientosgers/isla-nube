import { describe, expect, it } from 'vitest'

import { ruleReply } from '../brains/creator-talk.ts'
import { reflectionPrompt, visitorPrompt } from '../brains/prompts.ts'
import { createSave, parseSave } from '../storage/save-format.ts'
import { performMiracle } from './miracles.ts'
import { addReflection, recallableMemories, recordSaid, setPlan } from './minds.ts'
import { revealVisitor } from './reveal.ts'
import { put, testWorld } from './test-utils.ts'
import { arriveVisitor, leaveVisitor, visitorTalk } from './visitor.ts'
import type { WorldState } from './world.ts'

function joined(): WorldState {
  const world = testWorld()
  arriveVisitor(world, 'Pip', 'otter')
  return world
}

describe('the reveal', () => {
  it('is laughed off where the Creator never acted', () => {
    const world = joined()
    const before = { ...world.faith.levels }
    expect(revealVisitor(world)).toEqual({ ok: true })
    expect(world.faith.levels).toEqual(before)
    expect(world.faith.lastActTick).toBeNull()
    expect(visitorTalk(world)).toHaveLength(6)
    expect(visitorTalk(world)[0].text).toContain('hit your head')
  })

  it('is taken by each according to their faith', () => {
    const world = joined()
    world.faith.lastActTick = world.tick
    world.faith.levels.coco = 80
    world.faith.levels.luma = 10
    revealVisitor(world)
    const said = Object.fromEntries(visitorTalk(world).map((line) => [line.with, line.text]))
    expect(said.coco).toContain('THE CREATOR')
    expect(said.luma).toContain('How would I know')
    expect(world.faith.levels.coco).toBeGreaterThan(80)
  })

  it('cannot be undone, even by sailing away and coming back', () => {
    const world = joined()
    revealVisitor(world)
    expect(revealVisitor(world).ok).toBe(false)
    leaveVisitor(world)
    arriveVisitor(world, 'Nim', 'fox')
    expect(revealVisitor(world).ok).toBe(false)
    put(world, 'mei', 'shipwreck')
    world.faith.lastActTick = world.tick
    performMiracle(world, 'lightning')
    expect(world.visitor?.suspicion).toEqual({})
  })

  it('is told to the model only once it has happened', () => {
    const world = joined()
    put(world, 'mei', 'shipwreck')
    expect(visitorPrompt(world, 'mei', 'Hi').user).not.toContain('they are the Creator')
    expect(reflectionPrompt(world, 'mei', []).user).not.toContain('they are the Creator')
    revealVisitor(world)
    expect(visitorPrompt(world, 'mei', 'Hi').user).toContain('they are the Creator')
    expect(reflectionPrompt(world, 'mei', []).user).toContain('they are the Creator')
    expect(ruleReply(world, 'mei', 'What of the Creator?')).toContain('You say it is you')
  })

  it('survives a save and load', () => {
    const world = joined()
    revealVisitor(world)
    const parsed = parseSave(
      JSON.parse(JSON.stringify(createSave(world, { speed: 1 }, 0))) as unknown,
    )
    expect(parsed.ok && parsed.save.world.revelation).toEqual(world.revelation)
  })

  it('marks everything villagers think and say afterwards as the owner’s doing', () => {
    const world = joined()
    addReflection(world, 'mei', 'A quiet day.')
    expect(world.log.at(-1)?.owner).toBeUndefined()
    revealVisitor(world)
    addReflection(world, 'mei', 'Pip says they made the island.')
    expect(world.log.at(-1)?.owner).toBe(true)
    recordSaid(world, 'mei', 'coco', 'Did you hear Pip?')
    expect(world.log.at(-1)?.owner).toBe(true)
    setPlan(world, 'mei', { focus: 'socialize', why: 'Ask Pip more.' })
    expect(world.log.at(-1)?.owner).toBe(true)
    expect(recallableMemories(world, 'mei')).toHaveLength(2)
  })
})
