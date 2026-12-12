import { describe, expect, it } from 'vitest'
import {
  FOCUS_KINDS,
  MAX_MEMORIES,
  VILLAGER_IDS,
  addReflection,
  createWorld,
  setPlan,
  recordSaid,
} from '../engine/index.ts'
import {
  PROMPT_BUDGET_TOKENS,
  conversationPrompt,
  parseConversation,
  parsePlan,
  parseReflection,
  planPrompt,
  promptTokens,
  reflectionPrompt,
} from './prompts.ts'

describe('prompt builders', () => {
  it('conversation: names the speaker, the listener and the JSON keys', () => {
    const world = createWorld(5)
    const p = conversationPrompt(world, 'mei', 'tavi')
    expect(p.system).toContain('Mei the rabbit')
    expect(p.system).toContain('"say"')
    expect(p.user).toContain('talking with Tavi')
    expect(p.user).toContain('Needs (0-100)')
  })

  it('plan: lists every focus on the menu and the other five villagers', () => {
    const world = createWorld(5)
    const p = planPrompt(world, 'coco')
    for (const f of FOCUS_KINDS) expect(p.system).toContain(f)
    for (const o of VILLAGER_IDS.filter((v) => v !== 'coco')) {
      expect(p.system.toLowerCase()).toContain(o)
    }
    expect(p.system).not.toMatch(/target" \(one of: [^)]*Coco/)
  })

  it('reflection: includes the day events, or a quiet-day line', () => {
    const world = createWorld(5)
    expect(reflectionPrompt(world, 'tavi', ['Mei gave Tavi 2 food.']).user).toContain(
      'Mei gave Tavi',
    )
    expect(reflectionPrompt(world, 'tavi', []).user).toContain('Nothing much happened')
  })

  it('includes recent diary entries as memory', () => {
    const world = createWorld(5)
    addReflection(world, 'mei', 'Bruno shared wood with me.')
    expect(conversationPrompt(world, 'mei', 'bruno').user).toContain('Bruno shared wood with me.')
  })

  it('keeps every prompt within the token budget, even with a full diary and a long day', () => {
    const world = createWorld(5)
    for (let i = 0; i < MAX_MEMORIES + 4; i++) addReflection(world, 'coco', 'x'.repeat(240))
    const events = Array.from({ length: 40 }, () => 'Something happened today that is a bit long.')
    for (const id of ['coco', 'tavi', 'mei'] as const) {
      const other = id === 'coco' ? 'tavi' : 'coco'
      for (const p of [
        conversationPrompt(world, id, other),
        planPrompt(world, id),
        reflectionPrompt(world, id, events),
      ]) {
        expect(promptTokens(p)).toBeLessThan(PROMPT_BUDGET_TOKENS)
      }
    }
  })

  it('does not change the world', () => {
    const world = createWorld(5)
    const before = JSON.stringify(world)
    conversationPrompt(world, 'mei', 'tavi')
    planPrompt(world, 'mei')
    reflectionPrompt(world, 'mei', ['a'])
    expect(JSON.stringify(world)).toBe(before)
  })
})

describe('parsers feed the engine validators', () => {
  it('a model plan using a capitalised name is accepted by setPlan', () => {
    const world = createWorld(5)
    const raw = parsePlan({ focus: 'Socialize', target: 'Tavi', why: 'He looked lonely.' })
    expect(setPlan(world, 'mei', raw)).toEqual({ ok: true })
    expect(world.minds.mei.plan).toMatchObject({ focus: 'socialize', target: 'tavi' })
  })

  it('a focus that is not on the menu still gets refused by the engine', () => {
    const world = createWorld(5)
    const raw = parsePlan({ focus: 'conquer the island', target: null, why: '' })
    expect(setPlan(world, 'mei', raw).ok).toBe(false)
  })

  it('a conversation reply is recorded as a said line', () => {
    const world = createWorld(5)
    const { say } = parseConversation({ say: 'Good morning, Tavi!', thought: 'Be kind.' })
    expect(recordSaid(world, 'mei', 'tavi', say)).toEqual({ ok: true })
  })

  it('a reflection reply goes into the diary; a missing one is refused', () => {
    const world = createWorld(5)
    expect(addReflection(world, 'mei', parseReflection({ reflection: 'A calm day.' })).ok).toBe(
      true,
    )
    expect(addReflection(world, 'mei', parseReflection({ other: 1 })).ok).toBe(false)
  })
})
