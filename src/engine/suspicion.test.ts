import { describe, expect, it } from 'vitest'

import { ruleReply } from '../brains/creator-talk.ts'
import { visitorPrompt } from '../brains/prompts.ts'
import { createSave, parseSave } from '../storage/save-format.ts'
import { performMiracle } from './miracles.ts'
import { doubtOf, fadeSuspicion, SUSPECTS, WONDERING } from './suspicion.ts'
import { put, testWorld } from './test-utils.ts'
import { arriveVisitor, sayToVillager } from './visitor.ts'
import type { WorldState } from './world.ts'

/** The newcomer at the shipwreck with Mei and Luma; everyone else is away. */
function scene(): WorldState {
  const world = testWorld()
  arriveVisitor(world, 'Pip', 'otter')
  for (const v of Object.values(world.villagers)) v.location = 'quarry'
  put(world, 'mei', 'shipwreck')
  put(world, 'luma', 'shipwreck')
  return world
}

describe('suspicion', () => {
  it('rises only for those standing with the newcomer, fastest for Luma', () => {
    const world = scene()
    performMiracle(world, 'lightning')
    const { suspicion } = world.visitor!
    expect(suspicion.mei).toBeGreaterThan(0)
    expect(suspicion.luma).toBeGreaterThan(suspicion.mei!)
    expect(suspicion.bruno).toBeUndefined()
  })

  it('rises much more when the newcomer had just spoken of it', () => {
    const quiet = scene()
    const talked = scene()
    sayToVillager(talked, 'mei', 'I am so hungry, I wish there were more berries.')
    for (const world of [quiet, talked]) {
      world.places['berry-fields'].stock.food = 0
      performMiracle(world, 'harvest')
    }
    expect(talked.visitor!.suspicion.mei).toBeGreaterThan(quiet.visitor!.suspicion.mei!)
  })

  it('makes them wonder, then say so, which changes their answers', () => {
    const world = scene()
    world.visitor!.suspicion.mei = WONDERING - 1
    performMiracle(world, 'lightning')
    expect(doubtOf(world, 'mei')).toBe('wondering')
    expect(visitorPrompt(world, 'mei', 'Hi').user).toContain('strange things happen when Pip')

    world.visitor!.suspicion.mei = SUSPECTS - 1
    performMiracle(world, 'lightning')
    expect(doubtOf(world, 'mei')).toBe('suspects')
    expect(world.log.some((e) => e.type === 'visitor-answered' && e.villager === 'mei')).toBe(true)
    expect(ruleReply(world, 'mei', 'Do you believe in a creator?')).toContain('You tell me')
  })

  it('fades after a quiet day, but not the same day', () => {
    const world = scene()
    performMiracle(world, 'lightning')
    const level = world.visitor!.suspicion.mei!
    fadeSuspicion(world)
    expect(world.visitor!.suspicion.mei).toBe(level)
    world.tick += 24
    fadeSuspicion(world)
    expect(world.visitor!.suspicion.mei).toBeLessThan(level)
  })

  it('does not exist without a newcomer, and survives a save with one', () => {
    const alone = testWorld()
    performMiracle(alone, 'lightning')
    expect(alone.log.some((e) => e.type === 'suspected')).toBe(false)

    const world = scene()
    performMiracle(world, 'lightning')
    const parsed = parseSave(
      JSON.parse(JSON.stringify(createSave(world, { speed: 1 }, 0))) as unknown,
    )
    expect(parsed.ok && parsed.save.world.visitor).toEqual(world.visitor)
  })
})
