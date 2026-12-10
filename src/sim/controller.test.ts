import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { HOURS_PER_DAY, clockAt, createWorld, triggerEvent } from '../engine/index.ts'
import {
  BUBBLE_MS,
  MAX_FRAME_MS,
  MORNING_HOUR,
  SimulationController,
  TICKER_SIZE,
  randomSeed,
} from './controller.ts'
import { describe as describeEntry } from './happenings.ts'

/** Feed the controller `ms` of real time in 16 ms frames, like a browser would. */
function play(c: SimulationController, ms: number) {
  for (let t = 0; t < ms; t += 16) c.advance(Math.min(16, ms - t))
}

describe('SimulationController', () => {
  it('runs one game hour per real second at 1x', () => {
    const c = new SimulationController(1)
    const start = c.world.tick
    play(c, 3000)
    expect(c.world.tick - start).toBe(3)
  })

  it('runs faster at higher speeds', () => {
    const c = new SimulationController(1)
    c.setSpeed(5)
    const start = c.world.tick
    play(c, 2000)
    expect(c.world.tick - start).toBe(10)
  })

  it('stands still while paused, but keeps its real-time clock', () => {
    const c = new SimulationController(1)
    c.setPaused(true)
    const start = c.world.tick
    play(c, 5000)
    expect(c.world.tick).toBe(start)
    expect(c.elapsedMs).toBeGreaterThan(4900)
  })

  it('does not try to catch up after a long pause in frames (hidden tab)', () => {
    const c = new SimulationController(1)
    c.setSpeed(20)
    expect(c.advance(60_000)).toBe(Math.floor((MAX_FRAME_MS / 1000) * 20))
  })

  it('reports progress into the next hour for smooth drawing', () => {
    const c = new SimulationController(1)
    c.advance(250)
    expect(c.progress).toBeCloseTo(0.25)
  })

  it('steps one hour, or jumps to the next morning', () => {
    const c = new SimulationController(1)
    const start = c.world.tick
    c.stepHour()
    expect(c.world.tick).toBe(start + 1)
    c.nextMorning()
    expect(clockAt(c.world.tick).hour).toBe(MORNING_HOUR)
    expect(c.world.tick - start).toBeLessThanOrEqual(HOURS_PER_DAY + 1)
  })

  it('matches the headless engine exactly (the screen is just a view)', () => {
    const c = new SimulationController(42)
    c.setSpeed(20)
    play(c, 10_000)
    const headless = createWorld(42)
    fastForward(headless, c.world.tick - headless.tick)
    expect(c.world).toStrictEqual(headless)
  })

  it('shows a thought bubble for a while, then hides it', () => {
    const c = new SimulationController(1)
    c.stepHour()
    const id = (['bruno', 'luma', 'tavi', 'mei', 'coco', 'gizmo'] as const).find(
      (v) => c.visibleThought(v) !== null,
    )
    expect(id).toBeDefined()
    c.setPaused(true)
    play(c, BUBBLE_MS + 100)
    expect(c.visibleThought(id!)).toBeNull()
  })

  it('notifies subscribers with a new snapshot only when something changes', () => {
    const c = new SimulationController(1)
    let calls = 0
    const unsubscribe = c.subscribe(() => calls++)
    const before = c.getSnapshot()
    c.advance(100) // less than an hour: nothing visible changes
    expect(c.getSnapshot()).toBe(before)
    c.togglePause()
    expect(calls).toBe(1)
    expect(c.getSnapshot().paused).toBe(true)
    unsubscribe()
    c.togglePause()
    expect(calls).toBe(1)
  })

  it('keeps a short ticker of notable happenings, newest first', () => {
    const c = new SimulationController(1)
    for (let i = 0; i < 12; i++) {
      triggerEvent(c.world, 'stranger')
      c.stepHour()
    }
    const { happenings } = c.getSnapshot()
    expect(happenings.length).toBeLessThanOrEqual(TICKER_SIZE)
    expect(happenings[0].tick).toBeGreaterThanOrEqual(happenings[happenings.length - 1].tick)
  })

  it('shows ongoing weather in the snapshot', () => {
    const c = new SimulationController(1)
    triggerEvent(c.world, 'storm', 1)
    c.stepHour()
    expect(c.getSnapshot().events).toEqual(['storm'])
  })

  it('makes random seeds that are positive integers', () => {
    for (let i = 0; i < 100; i++) {
      const s = randomSeed()
      expect(Number.isInteger(s) && s > 0).toBe(true)
    }
  })

  it('starts a fresh island on reset', () => {
    const c = new SimulationController(1)
    c.nextMorning()
    c.reset(99)
    expect(c.world).toStrictEqual(createWorld(99))
    expect(c.getSnapshot()).toMatchObject({ seed: 99, happenings: [] })
  })
})

describe('happenings', () => {
  it('describes notable events and ignores routine ones', () => {
    expect(
      describeEntry({
        tick: 1,
        type: 'structure-completed',
        structure: 's1',
        kind: 'house',
        builders: ['bruno', 'mei', 'gizmo'],
        residents: ['bruno', 'mei'],
      }),
    ).toBe('A new house stands in the Village, built by Bruno, Mei and Gizmo.')
    expect(describeEntry({ tick: 1, type: 'summit-reached', villager: 'luma' })).toContain('Luma')
    expect(describeEntry({ tick: 1, type: 'arrived', villager: 'luma', place: 'river' })).toBeNull()
  })
})
