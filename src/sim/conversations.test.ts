import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { createWorld, type LogEntry } from '../engine/index.ts'
import { CHAT_MERGE_HOURS, FEED_SIZE, buildFeed } from './conversations.ts'

const talk = (tick: number, villager: 'bruno' | 'mei', to: 'bruno' | 'mei'): LogEntry => ({
  tick,
  type: 'action',
  villager,
  action: { type: 'talk', with: to },
})

describe('buildFeed', () => {
  it('lists chats, trades and performances, newest first', () => {
    const feed = buildFeed([
      talk(10, 'bruno', 'mei'),
      { tick: 20, type: 'trade', from: 'tavi', to: 'mei', give: { food: 2 }, get: { shells: 3 } },
      { tick: 30, type: 'performance', by: 'coco', audience: ['mei', 'tavi'], festival: false },
    ])
    expect(feed.map((i) => i.kind)).toStrictEqual(['performance', 'trade', 'chat'])
    expect(feed[0]?.text).toBe('Coco performs for Mei and Tavi.')
    expect(feed[1]?.text).toBe('Tavi gives 2 food to Mei for 3 shells.')
    expect(feed[2]?.people).toStrictEqual(['bruno', 'mei'])
  })

  it('ignores routine entries', () => {
    const feed = buildFeed([
      { tick: 1, type: 'action', villager: 'mei', action: { type: 'sleep' } },
      { tick: 2, type: 'found', villager: 'mei', resource: 'food', amount: 1 },
    ])
    expect(feed).toStrictEqual([])
  })

  it('merges repeated chats between the same pair, whoever speaks first', () => {
    const feed = buildFeed([
      talk(10, 'bruno', 'mei'),
      talk(11, 'mei', 'bruno'),
      talk(10 + CHAT_MERGE_HOURS, 'bruno', 'mei'),
    ])
    expect(feed).toHaveLength(1)
    expect(feed[0]).toMatchObject({ count: 3, tick: 10 + CHAT_MERGE_HOURS })
    expect(feed[0]?.text).toContain('3 times')
  })

  it('starts a new item after a long pause', () => {
    const feed = buildFeed([
      talk(10, 'bruno', 'mei'),
      talk(10 + CHAT_MERGE_HOURS + 1, 'bruno', 'mei'),
    ])
    expect(feed.map((i) => i.count)).toStrictEqual([1, 1])
  })

  it('names the place only when an arrival in the log proves it', () => {
    const withArrival = buildFeed([
      { tick: 5, type: 'arrived', villager: 'bruno', place: 'river' },
      talk(10, 'bruno', 'mei'),
    ])
    expect(withArrival[0]?.text).toBe('Bruno and Mei chat at Crystal River.')
    expect(buildFeed([talk(10, 'bruno', 'mei')])[0]?.text).toBe('Bruno and Mei chat.')
  })

  it('describes an empty audience and festivals', () => {
    const feed = buildFeed([
      { tick: 1, type: 'performance', by: 'coco', audience: [], festival: false },
      { tick: 2, type: 'performance', by: 'coco', audience: ['mei'], festival: true },
    ])
    expect(feed[0]?.text).toBe('Festival! Coco performs for Mei.')
    expect(feed[1]?.text).toBe('Coco performs to an empty crowd.')
  })

  it('keeps only the newest items and gives each a stable id', () => {
    const log: LogEntry[] = []
    for (let i = 0; i < 100; i++)
      log.push({ tick: i * 10, type: 'trade', from: 'tavi', to: 'mei', give: { food: 1 }, get: {} })
    const feed = buildFeed(log)
    expect(feed).toHaveLength(FEED_SIZE)
    expect(feed[0]?.id).toBe(99)
    const later = buildFeed([...log, ...log.slice(0, 1)])
    expect(later.find((i) => i.id === 99)).toBeDefined()
  })

  it('works on a real run', () => {
    const world = createWorld(4)
    fastForward(world, 5 * 24)
    const feed = buildFeed(world.log)
    expect(feed.length).toBeGreaterThan(0)
    expect(feed.length).toBeLessThanOrEqual(FEED_SIZE)
    expect(feed.every((i, n) => n === 0 || i.id < feed[n - 1]!.id)).toBe(true)
  })
})

describe('buildFeed: spoken lines', () => {
  it('shows a said line as a quote from one villager to another', () => {
    const feed = buildFeed([
      talk(10, 'bruno', 'mei'),
      { tick: 11, type: 'said', from: 'mei', to: 'bruno', text: 'Good morning, Bruno!' },
    ])
    expect(feed.map((i) => i.kind)).toStrictEqual(['said', 'chat'])
    expect(feed[0]?.text).toBe('Mei to Bruno: \u201cGood morning, Bruno!\u201d')
    expect(feed[0]?.people).toStrictEqual(['mei', 'bruno'])
  })
})
