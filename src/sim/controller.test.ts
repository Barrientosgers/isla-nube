import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import {
  HOURS_PER_DAY,
  clockAt,
  createWorld,
  pendingWhisper,
  sendWhisper,
  triggerEvent,
  type LogEntry,
} from '../engine/index.ts'
import {
  BUBBLE_MS,
  MAX_FRAME_MS,
  MORNING_HOUR,
  SPEEDS,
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

describe('SimulationController.load', () => {
  it('continues a given world, with its saved speed', () => {
    const world = createWorld(9)
    fastForward(world, 30)
    const c = new SimulationController(1)
    c.load(world, 5)
    expect(c.world).toBe(world)
    expect(c.getSnapshot()).toMatchObject({ seed: 9, tick: world.tick, speed: 5 })
    expect(c.settings.speed).toBe(5)
    play(c, 1000)
    expect(c.world.tick).toBe(6 + 30 + 5) // start tick + saved hours + 1 s at 5x
  })

  it('falls back to 1x for a speed it does not know', () => {
    const c = new SimulationController(1)
    c.load(createWorld(2), 7)
    expect(SPEEDS).not.toContain(7)
    expect(c.settings.speed).toBe(1)
  })

  it('clears thoughts and the ticker from the previous island', () => {
    const c = new SimulationController(1)
    play(c, 30_000)
    c.load(createWorld(2))
    expect(c.thoughts).toStrictEqual({})
    expect(c.getSnapshot().happenings).toStrictEqual([])
  })

  it('matches an uninterrupted run of the same seed', () => {
    const live = new SimulationController(4)
    const loaded = new SimulationController(1)
    const world = createWorld(4)
    fastForward(world, 20)
    loaded.load(world)
    for (let i = 0; i < 20; i++) live.stepHour()
    for (let i = 0; i < 10; i++) {
      live.stepHour()
      loaded.stepHour()
    }
    expect(loaded.world).toStrictEqual(live.world)
  })
})

describe('SimulationController.select', () => {
  it('opens and closes the inspector through the snapshot', () => {
    const c = new SimulationController(1)
    expect(c.getSnapshot().selected).toBeNull()
    c.select('mei')
    expect(c.getSnapshot().selected).toBe('mei')
    c.select(null)
    expect(c.getSnapshot().selected).toBeNull()
  })

  it('does not notify when the choice does not change', () => {
    const c = new SimulationController(1)
    let calls = 0
    c.subscribe(() => calls++)
    c.select(null)
    c.select('luma')
    c.select('luma')
    expect(calls).toBe(1)
  })
})

describe('SimulationController.onTick', () => {
  it('reports the tick after each batch of hours, not on every frame', () => {
    const c = new SimulationController(1)
    const ticks: number[] = []
    c.onTick((t) => ticks.push(t))
    const start = c.world.tick
    play(c, 500) // less than an hour
    expect(ticks).toStrictEqual([])
    play(c, 1500)
    c.stepHour()
    c.nextMorning()
    expect(ticks[0]).toBe(start + 1)
    expect(ticks.at(-1)).toBe(c.world.tick)
    expect(ticks.length).toBeGreaterThanOrEqual(3)
  })

  it('stops reporting after unsubscribe', () => {
    const c = new SimulationController(1)
    let calls = 0
    const off = c.onTick(() => calls++)
    c.stepHour()
    off()
    c.stepHour()
    expect(calls).toBe(1)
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

describe('SimulationController.attachMinds', () => {
  function spy() {
    const calls: string[] = []
    let entriesSeen: readonly LogEntry[] = []
    return {
      calls,
      entries: () => entriesSeen,
      hook: {
        beforeHour: () => calls.push('before'),
        afterHour: (_w: unknown, entries: readonly LogEntry[]) => {
          calls.push('after')
          entriesSeen = entries
        },
        handlesWhisper: () => false,
        narrate: () => Promise.resolve(null),
        reply: () => Promise.resolve(null),
        forget: () => calls.push('forget'),
      },
    }
  }

  it('tells the thinker when each hour begins and ends, in that order', () => {
    const c = new SimulationController(1)
    const s = spy()
    c.attachMinds(s.hook)
    c.stepHour()
    c.stepHour()
    expect(s.calls).toStrictEqual(['before', 'after', 'before', 'after'])
  })

  it("hands over the hour's log entries", () => {
    const c = new SimulationController(1)
    const s = spy()
    c.attachMinds(s.hook)
    const before = c.world.log.length
    c.stepHour()
    expect(s.entries().length).toBe(c.world.log.length - before)
  })

  it('does not change the island: the same seed still gives the same world', () => {
    const plain = new SimulationController(7)
    const watched = new SimulationController(7)
    watched.attachMinds(spy().hook)
    for (let i = 0; i < 30; i++) {
      plain.stepHour()
      watched.stepHour()
    }
    expect(JSON.stringify(watched.world)).toBe(JSON.stringify(plain.world))
  })

  it('forgets when a different island is opened, and stops calling once removed', () => {
    const c = new SimulationController(1)
    const s = spy()
    c.attachMinds(s.hook)
    c.reset(2)
    c.load(createWorld(3))
    expect(s.calls).toStrictEqual(['forget', 'forget'])
    c.attachMinds(null)
    c.stepHour()
    expect(s.calls).toHaveLength(2)
  })
})

describe('whispers', () => {
  it('are settled by the rules on the next hour when no other mind is thinking', () => {
    const c = new SimulationController(1)
    sendWhisper(c.world, 'mei', 'Bruno hides shells.')
    c.stepHour()
    expect(pendingWhisper(c.world, 'mei')).toBeNull()
  })

  it('publishes a whisper at once, and refuses an empty one', () => {
    const c = new SimulationController(1)
    let published = 0
    c.subscribe(() => published++)
    expect(c.whisper('mei', '  ').ok).toBe(false)
    expect(published).toBe(0)
    expect(c.whisper('mei', 'Hello.').ok).toBe(true)
    expect(published).toBe(1)
  })
})

describe('owner events', () => {
  it('starts one as the owner, tells it in the ticker, and will not double it', () => {
    const c = new SimulationController(1)
    expect(c.startEvent('storm')).toBe(true)
    expect(c.world.log.at(-1)).toMatchObject({ type: 'event-started', owner: true })
    expect(c.getSnapshot().events).toContain('storm')
    expect(c.getSnapshot().happenings).toHaveLength(1)
    expect(c.startEvent('storm')).toBe(false)
  })
})

describe('a decided whisper', () => {
  it('shows in a bubble that outlasts the next hour, and in the ticker', () => {
    const c = new SimulationController(1)
    c.whisper('mei', 'Bruno hides shells.')
    c.stepHour()
    const bubble = c.visibleThought('mei')
    expect(bubble).toContain('I believe what I heard.')
    expect(c.getSnapshot().happenings.map((h) => h.text)).toContain(
      'Mei believes a whisper, and now thinks less of Bruno.',
    )
    c.stepHour()
    expect(c.visibleThought('mei')).toBe(bubble)
  })
})

describe('god powers', () => {
  it('act at once, show in the ticker, and say when they cannot', () => {
    const c = new SimulationController(1)
    let published = 0
    c.subscribe(() => published++)
    expect(c.miracle('rain')).toBe(false)
    expect(published).toBe(0)

    expect(c.miracle('lightning')).toBe(true)
    expect(c.prophesy('stranger')).toBe(true)
    expect(c.command('gather')).toBe(true)
    c.setObedience('devoted')
    expect(published).toBe(4)
    expect(c.world.faith.obedience).toBe('devoted')
    expect(c.getSnapshot().happenings).toHaveLength(3)
  })
})

describe('the owner as a newcomer', () => {
  it('waits for a choice when asked to, then runs on', () => {
    const controller = new SimulationController(1)
    expect(controller.arrive('Pip', 'fox').ok).toBe(true)
    controller.setHolding(true)
    const start = controller.world.tick
    for (let i = 0; i < 8; i++) controller.advance(250)
    expect(controller.world.tick).toBe(start)
    controller.choose({ type: 'sleep' })
    for (let i = 0; i < 8; i++) controller.advance(250)
    expect(controller.world.tick).toBe(start + 1)
    expect(controller.getSnapshot().choice).toBeNull()
  })

  it('leaves the island running for everyone who has not joined', () => {
    const controller = new SimulationController(1)
    controller.setHolding(true)
    const start = controller.world.tick
    for (let i = 0; i < 4; i++) controller.advance(250)
    expect(controller.world.tick).toBe(start + 1)
  })
})
