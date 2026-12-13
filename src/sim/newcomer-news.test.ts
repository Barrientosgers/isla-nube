import { describe, expect, it } from 'vitest'

import { answerVisitor, arriveVisitor, revealVisitor, sayToVillager } from '../engine/index.ts'
import { put, testWorld } from '../engine/test-utils.ts'
import { visitorPosition, positionOf } from '../render/layout.ts'
import { buildFeed } from './conversations.ts'
import { buildHistory } from './history.ts'
import { dayLines, inspect } from './inspector.ts'
import { newsItems } from './news.ts'

function meeting() {
  const world = testWorld()
  arriveVisitor(world, 'Pip', 'otter')
  put(world, 'mei', 'shipwreck')
  sayToVillager(world, 'mei', 'Hello')
  answerVisitor(world, 'mei', 'Welcome!')
  return world
}

describe('the newcomer on the island', () => {
  it('stands clear of the villagers at the same place', () => {
    const world = meeting()
    expect(visitorPosition(world)!.y).toBeGreaterThan(positionOf(world, 'mei').y)
    expect(visitorPosition(testWorld())).toBeNull()
  })

  it('shows up in the chats and in the villager’s inspector', () => {
    const world = meeting()
    const feed = buildFeed(world.log).map((item) => item.text)
    expect(feed).toContain('Pip to Mei: “Hello”')
    expect(feed).toContain('Mei to Pip: “Welcome!”')
    const lines = inspect(world, 'mei', null).recent.map((line) => line.text)
    expect(lines).toContain('Pip says: “Hello”')
  })

  it('is left out of what diaries are written from', () => {
    expect(dayLines(meeting(), 'mei').join(' ')).not.toContain('Hello')
  })

  it('makes the news and the History Book', () => {
    const world = meeting()
    revealVisitor(world)
    const news = newsItems(world.log).map((item) => item.text)
    expect(news.some((text) => text.includes('washes ashore'))).toBe(true)
    expect(news.some((text) => text.includes('I am the Creator'))).toBe(true)
    const titles = buildHistory(world.log).map((entry) => entry.title)
    expect(titles).toEqual(
      expect.arrayContaining(['A newcomer arrives', 'The Creator is revealed']),
    )
    expect(inspect(world, 'mei', null).newcomer).toContain('claims to be the Creator')
  })
})
