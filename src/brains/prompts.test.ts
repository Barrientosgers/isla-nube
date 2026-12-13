import { describe, expect, it } from 'vitest'
import {
  FOCUS_KINDS,
  MAX_MEMORIES,
  VILLAGER_IDS,
  addReflection,
  createWorld,
  setPlan,
  recordSaid,
  sendWhisper,
  pendingWhisper,
  resolveWhisper,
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
  whisperPrompt,
  parseWhisper,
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

  it('conversation: says what just happened at a trade or a performance', () => {
    const world = createWorld(5)
    const trade = conversationPrompt(world, 'tavi', 'mei', {
      kind: 'trade',
      gave: { food: 2 },
      got: { shells: 3 },
    })
    expect(trade.user).toContain('you gave 2 food and got 3 shells')
    const show = conversationPrompt(world, 'coco', 'mei', { kind: 'performance', festival: true })
    expect(show.user).toContain('leading a festival')
    expect(conversationPrompt(world, 'coco', 'mei').user).not.toContain('festival')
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

  it('plan: asks about today or tomorrow', () => {
    const world = createWorld(5)
    expect(planPrompt(world, 'mei').user).toContain('focus for today')
    const tomorrow = planPrompt(world, 'mei', 'tomorrow')
    expect(tomorrow.user).toContain('focus for tomorrow')
    expect(tomorrow.system).toContain('this is your focus tomorrow')
  })

  it('plan: describes how each neighbour feels and who looks hungry, to ground the target', () => {
    const world = createWorld(5)
    world.relationships.mei.tavi = 70
    world.villagers.bruno.needs.food = 10
    const { user } = planPrompt(world, 'mei')
    expect(user).toContain('Tavi (a close friend')
    expect(user).toContain('Bruno (')
    expect(user).toMatch(/Bruno \([^)]*looks hungry\)/)
    expect(user).not.toMatch(/Tavi \([^)]*looks hungry\)/)
  })

  it('reflection: leaves out stats and last nights diary, which the model copied and quoted', () => {
    const world = createWorld(5)
    addReflection(world, 'coco', 'Yesterday I remember the Berry Fields fondly.')
    const p = reflectionPrompt(world, 'coco', ['Coco performs.'])
    expect(p.user).not.toContain('Berry Fields fondly')
    expect(p.user).not.toContain('Needs (0-100)')
    expect(p.user).not.toContain('You carry')
    expect(p.system).toMatch(/fresh words/)
    expect(p.system).toMatch(/Never mention numbers/)
  })

  it('conversation and plan prompts also forbid quoting stats', () => {
    const world = createWorld(5)
    expect(conversationPrompt(world, 'mei', 'tavi').system).toMatch(/Never mention numbers/)
    expect(planPrompt(world, 'mei').system).toMatch(/Never mention numbers/)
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
        planPrompt(world, id, 'tomorrow'),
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

describe('whisper prompts', () => {
  const setUp = () => {
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'Bruno hides shells.')
    return world
  }

  it('asks what to do with it, within budget', () => {
    const world = setUp()
    const prompt = whisperPrompt(world, 'tavi', pendingWhisper(world, 'tavi')!)
    expect(prompt.system).toContain('"believe"')
    expect(prompt.user).toContain('Bruno hides shells.')
    expect(promptTokens(prompt)).toBeLessThan(PROMPT_BUDGET_TOKENS)
  })

  it('states how trusting each villager is, and does not offer the one named', () => {
    const world = setUp()
    sendWhisper(world, 'luma', 'Bruno hides shells.')
    const tavi = whisperPrompt(world, 'tavi', pendingWhisper(world, 'tavi')!)
    const luma = whisperPrompt(world, 'luma', pendingWhisper(world, 'luma')!)
    expect(tavi.system).toContain('usually trust')
    expect(luma.system).toContain('skeptic: you do not believe')
    expect(tavi.system).not.toMatch(/one of: [^)]*Bruno[^)]*, to repeat/)
  })

  it('carries a decided whisper into later words and the diary, until it fades', () => {
    const world = setUp()
    resolveWhisper(world, 'tavi', { believe: true })
    expect(conversationPrompt(world, 'tavi', 'mei').user).toContain('You believe it.')
    expect(reflectionPrompt(world, 'tavi', []).user).toContain('Bruno hides shells.')
    world.tick += 10 * 24
    expect(conversationPrompt(world, 'tavi', 'mei').user).not.toContain('Bruno hides shells.')
  })

  it('only lets a whisper turn a villager against someone it names', () => {
    expect(parseWhisper({ believe: 'No', about: 'Mei' }, 'tavi', 'Bruno hides.')).toMatchObject({
      believe: false,
      about: null,
    })
    expect(parseWhisper({ believe: true, about: 'BRUNO' }, 'tavi', 'Bruno hides.')).toMatchObject({
      about: 'bruno',
    })
  })
})

describe('the diary with a prayer', () => {
  it('asks for both only on an evening they prayed, within budget', () => {
    const world = createWorld(1)
    expect(reflectionPrompt(world, 'mei', []).system).not.toContain('"prayer"')
    world.faith.prayers.push({
      tick: world.tick,
      from: 'mei',
      need: 'rain',
      text: 'x',
      state: 'waiting',
    })
    const prompt = reflectionPrompt(world, 'mei', [])
    expect(prompt.system).toContain('"prayer"')
    expect(prompt.user).toContain('prayed tonight for rain')
    expect(promptTokens(prompt)).toBeLessThan(PROMPT_BUDGET_TOKENS)
  })
})
