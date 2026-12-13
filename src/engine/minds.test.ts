import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import {
  FOCUS_KINDS,
  MAX_MEMORIES,
  MAX_REFLECTION,
  MAX_SAID,
  MAX_WHY,
  activePlan,
  addReflection,
  compactLog,
  diaryDay,
  MAX_WHISPER,
  MAX_WHISPER_DROP,
  MAX_WHISPERS,
  pendingWhisper,
  recallableMemories,
  resolveWhisper,
  sendWhisper,
  triggerEvent,
  expireEvents,
  WHISPER_TRACE_DAYS,
  cleanText,
  createWorld,
  emptyMinds,
  recordSaid,
  setPlan,
  tickAtStartOfDay,
} from './index.ts'

describe('cleanText', () => {
  it('turns control characters and line breaks into single spaces and trims', () => {
    expect(cleanText('  hello\n\nworld\t!\u0007  ', 50)).toBe('hello world !')
  })

  it('refuses things that are not words', () => {
    for (const bad of [undefined, null, 42, {}, [], '', '   \n\t '])
      expect(cleanText(bad, 50)).toBeNull()
  })

  it('cuts long text to the limit with an ellipsis, without splitting an emoji', () => {
    expect(cleanText('a'.repeat(30), 10)).toBe(`${'a'.repeat(9)}…`)
    const cut = cleanText('🙂'.repeat(20), 5)!
    expect(Array.from(cut)).toHaveLength(5)
    expect(cut.endsWith('…')).toBe(true)
  })

  it('keeps text that already fits as it is', () => {
    expect(cleanText('Good morning, Tavi!', 19)).toBe('Good morning, Tavi!')
  })
})

describe('setPlan', () => {
  it('stores a valid plan for today and logs it', () => {
    const world = createWorld(1)
    const result = setPlan(world, 'mei', {
      focus: 'food',
      target: 'bruno',
      why: 'Bruno skipped lunch.',
    })
    expect(result).toStrictEqual({ ok: true })
    expect(world.minds.mei.plan).toStrictEqual({
      day: 1,
      focus: 'food',
      target: 'bruno',
      why: 'Bruno skipped lunch.',
    })
    expect(world.log.at(-1)).toMatchObject({ type: 'planned', villager: 'mei', focus: 'food' })
  })

  it('refuses a focus that is not on the menu, and changes nothing', () => {
    const world = createWorld(1)
    const logLength = world.log.length
    for (const raw of [{ focus: 'conquer' }, { focus: 7 }, {}, null, 'food', ['food']]) {
      expect(setPlan(world, 'mei', raw).ok).toBe(false)
    }
    expect(world.minds.mei.plan).toBeNull()
    expect(world.log).toHaveLength(logLength)
  })

  it('drops a target that is not another villager instead of refusing the plan', () => {
    const world = createWorld(1)
    setPlan(world, 'mei', { focus: 'trade', target: 'Berry Fields' })
    expect(world.minds.mei.plan?.target).toBeNull()
    setPlan(world, 'mei', { focus: 'trade', target: 'mei' })
    expect(world.minds.mei.plan?.target).toBeNull()
  })

  it('cleans and limits the reason', () => {
    const world = createWorld(1)
    setPlan(world, 'luma', { focus: 'explore', why: `x\n${'y'.repeat(500)}` })
    expect(world.minds.luma.plan?.why).toHaveLength(MAX_WHY)
    setPlan(world, 'luma', { focus: 'explore', why: 123 })
    expect(world.minds.luma.plan?.why).toBe('')
  })

  it('lets a new plan replace the old one', () => {
    const world = createWorld(1)
    setPlan(world, 'coco', { focus: 'perform' })
    setPlan(world, 'coco', { focus: 'rest' })
    expect(world.minds.coco.plan?.focus).toBe('rest')
  })

  it('offers a menu of ten focuses', () => {
    expect(FOCUS_KINDS).toHaveLength(10)
  })
})

describe('activePlan', () => {
  it('is today only: the plan expires when the day changes', () => {
    const world = createWorld(1)
    setPlan(world, 'tavi', { focus: 'trade' })
    expect(activePlan(world, 'tavi')?.focus).toBe('trade')
    world.tick = tickAtStartOfDay(2) + 1
    expect(activePlan(world, 'tavi')).toBeNull()
    expect(world.minds.tavi.plan).not.toBeNull() // still stored, just no longer active
  })

  it('is null for a villager who never planned', () => {
    expect(activePlan(createWorld(1), 'bruno')).toBeNull()
  })
})

describe('addReflection', () => {
  it('adds a diary entry stamped with the time and logs it', () => {
    const world = createWorld(1)
    expect(addReflection(world, 'mei', 'Bruno shared his wood. I owe him.')).toStrictEqual({
      ok: true,
    })
    expect(world.minds.mei.memories).toStrictEqual([
      { tick: world.tick, day: 1, kind: 'reflection', text: 'Bruno shared his wood. I owe him.' },
    ])
    expect(world.log.at(-1)).toMatchObject({ type: 'reflected', villager: 'mei' })
  })

  it('refuses empty or non-text reflections', () => {
    const world = createWorld(1)
    expect(addReflection(world, 'mei', '  ').ok).toBe(false)
    expect(addReflection(world, 'mei', { text: 'hi' }).ok).toBe(false)
    expect(world.minds.mei.memories).toStrictEqual([])
  })

  it('limits the length and keeps only the newest entries', () => {
    const world = createWorld(1)
    for (let i = 0; i < MAX_MEMORIES + 5; i++) addReflection(world, 'mei', `day ${i}`)
    const { memories } = world.minds.mei
    expect(memories).toHaveLength(MAX_MEMORIES)
    expect(memories[0]?.text).toBe('day 5')
    expect(memories.at(-1)?.text).toBe(`day ${MAX_MEMORIES + 4}`)
    addReflection(world, 'mei', 'z'.repeat(1000))
    expect(Array.from(world.minds.mei.memories.at(-1)!.text)).toHaveLength(MAX_REFLECTION)
  })
})

describe('recordSaid', () => {
  it('logs what was said, between two different villagers', () => {
    const world = createWorld(1)
    expect(recordSaid(world, 'coco', 'tavi', 'Come hear my new song!')).toStrictEqual({ ok: true })
    expect(world.log.at(-1)).toMatchObject({
      type: 'said',
      from: 'coco',
      to: 'tavi',
      text: 'Come hear my new song!',
    })
  })

  it('refuses a listener who does not exist, talking to yourself, and empty words', () => {
    const world = createWorld(1)
    const logLength = world.log.length
    expect(recordSaid(world, 'coco', 'nobody', 'hi').ok).toBe(false)
    expect(recordSaid(world, 'coco', 'coco', 'hi').ok).toBe(false)
    expect(recordSaid(world, 'coco', 'mei', '').ok).toBe(false)
    expect(world.log).toHaveLength(logLength)
  })

  it('limits the length of a line', () => {
    const world = createWorld(1)
    recordSaid(world, 'coco', 'mei', 'la '.repeat(200))
    const entry = world.log.at(-1)
    expect(entry?.type === 'said' && Array.from(entry.text).length).toBe(MAX_SAID)
  })
})

describe('minds and the rest of the world', () => {
  it('start empty for everyone', () => {
    expect(createWorld(1).minds).toStrictEqual(emptyMinds())
  })

  it('never touch the random generator, needs or relationships', () => {
    const a = createWorld(3)
    const b = createWorld(3)
    setPlan(a, 'mei', { focus: 'food', target: 'tavi', why: 'x' })
    addReflection(a, 'mei', 'a thought')
    recordSaid(a, 'mei', 'tavi', 'hello')
    expect(a.rng).toStrictEqual(b.rng)
    expect(a.villagers).toStrictEqual(b.villagers)
    expect(a.relationships).toStrictEqual(b.relationships)
  })

  it('survive a JSON round trip, and leave a RuleBrain run exactly as it was', () => {
    const world = createWorld(4)
    fastForward(world, 48)
    setPlan(world, 'coco', { focus: 'perform', target: 'mei', why: 'A festival soon.' })
    addReflection(world, 'coco', 'The crowd loved it.')
    expect(JSON.parse(JSON.stringify(world))).toStrictEqual(world)

    const plain = createWorld(4)
    fastForward(plain, 48)
    expect(world.villagers).toStrictEqual(plain.villagers)
  })
})

describe('whispers', () => {
  it('waits for a decision and is marked as the owner\u2019s in the log', () => {
    const world = createWorld(1)
    expect(sendWhisper(world, 'tavi', '  Bruno\nhides shells.  ')).toStrictEqual({ ok: true })
    expect(pendingWhisper(world, 'tavi')).toMatchObject({
      text: 'Bruno hides shells.',
      from: null,
      stance: 'pending',
    })
    expect(world.log.at(-1)).toMatchObject({ type: 'whispered', to: 'tavi', owner: true })
  })

  it('refuses strangers and empty words, and cuts and caps the rest', () => {
    const world = createWorld(1)
    expect(sendWhisper(world, 'nobody', 'hi').ok).toBe(false)
    expect(sendWhisper(world, 'tavi', '   ').ok).toBe(false)
    for (let i = 0; i < MAX_WHISPERS + 3; i++) sendWhisper(world, 'tavi', 'z'.repeat(1000))
    expect(world.minds.tavi.whispers).toHaveLength(MAX_WHISPERS)
    expect(Array.from(world.minds.tavi.whispers[0]!.text)).toHaveLength(MAX_WHISPER)
  })

  it('lowers liking only when believed, and never by more than the limit', () => {
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'Bruno hides shells.')
    resolveWhisper(world, 'tavi', { believe: false, about: 'bruno', drop: 10 })
    expect(world.relationships.tavi.bruno).toBe(0)

    sendWhisper(world, 'tavi', 'He really does.')
    resolveWhisper(world, 'tavi', { believe: true, about: 'bruno', drop: 999 })
    expect(world.relationships.tavi.bruno).toBe(-MAX_WHISPER_DROP)
    expect(world.relationships.bruno.tavi).toBe(0)
    expect(world.log.at(-1)).toMatchObject({ type: 'whisper-decided', owner: true })
    expect(pendingWhisper(world, 'tavi')).toBeNull()
  })

  it('never lets a whisper raise liking or turn a villager on themselves', () => {
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'a')
    resolveWhisper(world, 'tavi', { believe: true, about: 'bruno', drop: -50 })
    sendWhisper(world, 'tavi', 'b')
    resolveWhisper(world, 'tavi', { believe: true, about: 'tavi', drop: 10 })
    expect(world.relationships.tavi.bruno).toBe(0)
    expect(world.relationships.tavi.tavi).toBeUndefined()
  })

  it('can be passed on once, and no further', () => {
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'The summit hides treasure.')
    resolveWhisper(world, 'tavi', { believe: true, tell: 'coco' })
    expect(pendingWhisper(world, 'coco')).toMatchObject({ from: 'tavi' })
    resolveWhisper(world, 'coco', { believe: true, tell: 'mei' })
    expect(pendingWhisper(world, 'mei')).toBeNull()
  })

  it('is never passed to someone it is about', () => {
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'Bruno hides shells.')
    resolveWhisper(world, 'tavi', { believe: true, tell: 'bruno' })
    expect(pendingWhisper(world, 'bruno')).toBeNull()
    expect(world.log.at(-1)).toMatchObject({ type: 'whisper-decided', told: null })
  })

  it('refuses a decision when nothing is waiting or nothing was decided', () => {
    const world = createWorld(1)
    expect(resolveWhisper(world, 'mei', { believe: true }).ok).toBe(false)
    sendWhisper(world, 'mei', 'x')
    expect(resolveWhisper(world, 'mei', { believe: 'yes' }).ok).toBe(false)
    expect(pendingWhisper(world, 'mei')).not.toBeNull()
  })
})

describe('what a whisper leaves behind', () => {
  it('marks what the villager says, plans and writes, until it fades', () => {
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'Bruno hides shells.')
    setPlan(world, 'tavi', { focus: 'trade' })
    recordSaid(world, 'tavi', 'mei', 'Have you counted your shells?')
    addReflection(world, 'tavi', 'I will watch Bruno.')
    expect(world.log.slice(-3).map((e) => e.owner)).toStrictEqual([true, true, true])

    world.tick += WHISPER_TRACE_DAYS * 24
    recordSaid(world, 'tavi', 'mei', 'Nice day.')
    expect(world.log.at(-1)).not.toHaveProperty('owner')
    expect(recallableMemories(world, 'tavi')).toStrictEqual([])
    expect(world.minds.tavi.memories).toHaveLength(1)
  })

  it('marks the diary of a listener, but not their own words', () => {
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'Bruno hides shells.')
    recordSaid(world, 'tavi', 'mei', 'Bruno hides shells!')
    addReflection(world, 'mei', 'Tavi says odd things.')
    expect(world.minds.mei.memories[0]?.owner).toBe(true)
    recordSaid(world, 'mei', 'bruno', 'Hello.')
    expect(world.log.at(-1)).not.toHaveProperty('owner')
  })

  it('stays in the log after compaction', () => {
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'x')
    resolveWhisper(world, 'tavi', { believe: false })
    world.tick += 30 * 24
    const types = compactLog(world).map((e) => e.type)
    expect(types).toContain('whispered')
    expect(types).toContain('whisper-decided')
  })
})

describe('storyteller events', () => {
  it('marks the start and the end as the owner\u2019s', () => {
    const world = createWorld(1)
    triggerEvent(world, 'storm', 1, true)
    expect(world.log.at(-1)).toMatchObject({ type: 'event-started', owner: true })
    world.tick += 24
    expireEvents(world)
    expect(world.log.at(-1)).toMatchObject({ type: 'event-ended', owner: true })
  })

  it('leaves events that happen by chance unmarked', () => {
    const world = createWorld(1)
    triggerEvent(world, 'storm', 1)
    expect(world.log.at(-1)).not.toHaveProperty('owner')
    expect(world.activeEvents[0]).not.toHaveProperty('owner')
  })
})

describe('diary days', () => {
  it('counts a diary written after midnight as the day before', () => {
    expect(diaryDay(22)).toBe(1)
    expect(diaryDay(24 + 3)).toBe(1)
    expect(diaryDay(24 + 22)).toBe(2)
    const world = createWorld(1)
    world.tick = 24 + 3
    addReflection(world, 'mei', 'Late writing.')
    expect(world.minds.mei.memories[0]?.day).toBe(1)
  })
})
