import { describe, expect, it } from 'vitest'

import { arriveVisitor, sayToVillager, visitorTalk, type VillagerId } from '../engine/index.ts'
import { put, testWorld } from '../engine/test-utils.ts'
import { SimulationController } from '../sim/controller.ts'
import { Coprocessor, type ChatClient } from './coprocessor.ts'
import { ruleReply, stanceOf } from './creator-talk.ts'
import { PROMPT_BUDGET_TOKENS, promptTokens, visitorPrompt } from './prompts.ts'

function meeting(id: VillagerId = 'mei') {
  const world = testWorld()
  arriveVisitor(world, 'Pip', 'otter')
  put(world, id, 'shipwreck')
  return world
}

describe('what a villager thinks of the Creator', () => {
  it('knows nothing of one until the Creator has acted', () => {
    const world = meeting()
    expect(stanceOf(world, 'mei')).toBe('unaware')
    expect(ruleReply(world, 'mei', 'Is there a god?')).toContain('never thought')
  })

  it('follows their faith afterwards', () => {
    const world = meeting()
    world.faith.lastActTick = world.tick
    world.faith.levels.mei = 90
    world.faith.levels.luma = 10
    expect(stanceOf(world, 'mei')).toBe('devout')
    expect(stanceOf(world, 'luma')).toBe('doubts')
  })
})

describe('talking with the newcomer', () => {
  it('only reaches someone who is standing there', () => {
    const world = meeting()
    put(world, 'tavi', 'quarry')
    expect(sayToVillager(world, 'tavi', 'Hello').ok).toBe(false)
    expect(sayToVillager(world, 'mei', '  ').ok).toBe(false)
    expect(sayToVillager(world, 'mei', 'Hello\nthere').ok).toBe(true)
    expect(visitorTalk(world)).toMatchObject([{ with: 'mei', mine: true, text: 'Hello there' }])
    expect(world.log.at(-1)?.owner).toBe(true)
  })

  it('never tells the model who the newcomer really is', () => {
    const world = meeting()
    world.faith.lastActTick = world.tick
    sayToVillager(world, 'mei', 'Hello')
    const prompt = visitorPrompt(world, 'mei', 'Hello')
    const whole = `${prompt.system} ${prompt.user}`
    expect(whole).toContain('a newcomer who washed ashore')
    expect(whole).not.toMatch(/owner|player|secretly|are the Creator|is the Creator/i)
    expect(promptTokens(prompt)).toBeLessThan(PROMPT_BUDGET_TOKENS)
  })

  it('answers with a fixed line without Local AI', async () => {
    const controller = new SimulationController(1)
    controller.arrive('Pip', 'fox')
    put(controller.world, 'mei', 'shipwreck')
    expect(await controller.say('mei', 'Hello')).toBe(true)
    const lines = visitorTalk(controller.world)
    expect(lines.map((line) => line.mine)).toEqual([true, false])
    expect(controller.getSnapshot().replying).toBeNull()
  })

  it('answers with the model’s words when it is ready', async () => {
    const client: ChatClient = {
      health: () => Promise.resolve({ ok: true, models: [], hasModel: true }),
      chatJson: () =>
        Promise.resolve({ ok: true, attempts: 1, value: { say: 'Welcome, little otter.' } }),
    }
    const co = new Coprocessor(client)
    await co.start()
    const world = meeting()
    expect(await co.reply(world, 'mei', 'Hello')).toBe('Welcome, little otter.')
    expect(co.calls.at(-1)).toMatchObject({ kind: 'reply', villager: 'mei', applied: true })
    expect(co.status().callsToday).toBe(1)
  })

  it('drops an answer meant for an island that was left behind', async () => {
    const controller = new SimulationController(1)
    controller.arrive('Pip', 'fox')
    put(controller.world, 'mei', 'shipwreck')
    const pending = controller.say('mei', 'Hello')
    controller.reset(2)
    expect(await pending).toBe(false)
    expect(visitorTalk(controller.world)).toEqual([])
  })
})
