import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { compactLog, isNotable } from './compact.ts'
import type { LogEntry } from './log.ts'
import { createWorld } from './world.ts'

describe('isNotable', () => {
  it('keeps firsts and disasters but not routine work', () => {
    expect(isNotable({ tick: 1, type: 'summit-reached', villager: 'luma' })).toBe(true)
    expect(isNotable({ tick: 1, type: 'fire-out' })).toBe(true)
    expect(isNotable({ tick: 1, type: 'arrived', villager: 'mei', place: 'berry-fields' })).toBe(
      false,
    )
  })

  it('keeps festivals but not everyday songs', () => {
    const song = (festival: boolean): LogEntry => {
      return { tick: 1, type: 'performance', by: 'coco', audience: ['mei'], festival }
    }
    expect(isNotable(song(true))).toBe(true)
    expect(isNotable(song(false))).toBe(false)
  })
})

describe('compactLog', () => {
  const world = createWorld(7)
  fastForward(world, 20 * 24)
  const compacted = compactLog(world, 7)

  it('keeps every entry from the last 7 days', () => {
    const cutoff = world.tick - 7 * 24
    expect(compacted.filter((e) => e.tick >= cutoff)).toStrictEqual(
      world.log.filter((e) => e.tick >= cutoff),
    )
  })

  it('keeps only notable entries before that, in order', () => {
    const cutoff = world.tick - 7 * 24
    const old = compacted.filter((e) => e.tick < cutoff)
    expect(old.every(isNotable)).toBe(true)
    expect(old).toStrictEqual(world.log.filter((e) => e.tick < cutoff && isNotable(e)))
  })

  it('makes the log much smaller without touching the world', () => {
    const before = world.log.length
    expect(compacted.length).toBeLessThan(before / 2)
    expect(world.log.length).toBe(before)
  })

  it('does not change what happens next', () => {
    const full = createWorld(9)
    fastForward(full, 10 * 24)
    const trimmed = structuredClone(full)
    trimmed.log = compactLog(trimmed, 1)

    fastForward(full, 5 * 24)
    fastForward(trimmed, 5 * 24)
    const { log: fullLog, ...fullRest } = full
    const { log: trimmedLog, ...trimmedRest } = trimmed
    expect(trimmedRest).toStrictEqual(fullRest)
    expect(trimmedLog.slice(-50)).toStrictEqual(fullLog.slice(-50))
  })
})
