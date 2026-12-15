import { describe, expect, it } from 'vitest'
import { compactLog, createWorld, setLanguage } from '../engine/index.ts'
import { fastForward } from '../brains/runner.ts'
import { MAX_FRAME_MS, SimulationController } from '../sim/controller.ts'
import { ownerTraces, parseReplay, worldAt, type Replay } from './format.ts'
import { applyPatch, diff } from './patch.ts'
import { Recorder } from './recorder.ts'

/** Record `hours` of a fresh island with the language on, as the script does. */
function recorded(seed: number, hours: number, act?: (c: SimulationController) => void) {
  const controller = new SimulationController(seed)
  controller.setLanguage(true)
  const recorder = new Recorder(controller)
  act?.(controller)
  while (recorder.hours < hours) controller.advance(MAX_FRAME_MS)
  return { controller, recorder }
}

const throughJson = (replay: Replay): unknown => JSON.parse(JSON.stringify(replay))

describe('patch', () => {
  it('turns one object into another', () => {
    const before = { a: 1, b: { c: [1, 2], d: 'x' }, gone: true }
    const after = { a: 1, b: { c: [1, 2, 3], d: 'x' }, added: { e: null } }
    const patch = diff(before, after)!
    const target = structuredClone(before)
    applyPatch(target, patch)
    expect(target).toEqual(after)
    expect(diff(after, structuredClone(after))).toBeNull()
  })

  it('cannot reach outside the object', () => {
    const target: Record<string, unknown> = { a: {} }
    applyPatch(target, JSON.parse('{"sub":{"__proto__":{"set":{"polluted":1}}}}'))
    applyPatch(target, JSON.parse('{"set":{"__proto__":{"polluted":1}}}'))
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.getPrototypeOf(target)).toBe(Object.prototype)
  })
})

describe('replay', () => {
  it('rebuilds the island as it was at any hour', () => {
    const { controller, recorder } = recorded(42, 72)
    const replay = recorder.finish({ minds: 'rules' })

    const same = createWorld(42)
    setLanguage(same, true)
    for (const hours of [0, 30, 72]) {
      const world = structuredClone(same)
      fastForward(world, hours)
      const { rng: _rng, ...expected } = world
      expect(worldAt(replay, hours)).toMatchObject(expected)
    }
    expect(worldAt(replay, 72).log).toEqual(controller.world.log)
  })

  it('keeps the whole log, including what a save would trim', () => {
    const { recorder } = recorded(7, 24 * 10)
    const end = worldAt(recorder.finish({ minds: 'rules' }), 240)
    expect(end.log.length).toBeGreaterThan(compactLog(end).length)
  })

  it('records thought bubbles, and what was said aloud', () => {
    const { recorder } = recorded(42, 72)
    const thoughts = recorder
      .finish({ minds: 'rules' })
      .frames.flatMap((f) => [...Object.values(f.thoughts)])
    expect(thoughts.some((t) => t.held)).toBe(true)
    expect(thoughts.some((t) => !t.held)).toBe(true)
  })

  it('loads again after being written to a file', () => {
    const replay = recorded(42, 48).recorder.finish({ minds: 'rules' })
    const result = parseReplay(throughJson(replay))
    expect(result).toMatchObject({ ok: true })
    if (result.ok) expect(worldAt(result.replay, 48)).toEqual(worldAt(replay, 48))
  })

  it.each([
    ['a whisper', (c: SimulationController) => c.whisper('luma', 'Trust Tavi')],
    ['a miracle', (c: SimulationController) => c.miracle('harvest')],
    ['a storm', (c: SimulationController) => c.startEvent('storm')],
    ['a command', (c: SimulationController) => c.command('build')],
    ['a visitor', (c: SimulationController) => c.arrive('Pip', 'fox')],
  ])('refuses an island with %s of the owner’s', (_, act) => {
    const { recorder } = recorded(42, 24, act)
    expect(() => recorder.finish({ minds: 'rules' })).toThrow('Not publishable')
  })

  it('refuses a file that was edited to hold the owner’s actions', () => {
    const replay = recorded(42, 24).recorder.finish({ minds: 'rules' })
    replay.frames[3].entries.push({ tick: 10, type: 'miracle', miracle: 'rain', owner: true })
    expect(ownerTraces(worldAt(replay, 24))).not.toEqual([])
    expect(parseReplay(throughJson(replay))).toMatchObject({ ok: false })
  })

  it('refuses files that are not replays, or are damaged', () => {
    expect(parseReplay(null)).toMatchObject({ ok: false })
    expect(parseReplay({ format: 'isla-nube-save' })).toMatchObject({ ok: false })
    const replay = recorded(42, 2).recorder.finish({ minds: 'rules' })
    replay.frames[1].patch = { set: { villagers: 'gone' } }
    expect(parseReplay(throughJson(replay))).toMatchObject({ ok: false })
  })
})
