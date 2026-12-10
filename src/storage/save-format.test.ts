import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import { createWorld } from '../engine/index.ts'
import { SAVE_FORMAT, SAVE_VERSION, createSave, parseSave } from './save-format.ts'

function sampleSave() {
  const world = createWorld(5)
  fastForward(world, 10 * 24)
  return { world, save: createSave(world, { speed: 2 }, 1_700_000_000_000) }
}

/** A JSON copy, so tests can break it without touching the original. */
function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

describe('createSave', () => {
  it('wraps the world in a versioned envelope', () => {
    const { save } = sampleSave()
    expect(save).toMatchObject({
      format: SAVE_FORMAT,
      version: SAVE_VERSION,
      savedAt: 1_700_000_000_000,
      settings: { speed: 2 },
    })
  })

  it('compacts the log but leaves the live world alone', () => {
    const { world, save } = sampleSave()
    expect(save.world.log.length).toBeLessThan(world.log.length)
    expect(save.world.tick).toBe(world.tick)
    save.world.villagers.mei.needs.food = -999
    expect(world.villagers.mei.needs.food).not.toBe(-999)
  })
})

describe('parseSave', () => {
  it('accepts its own saves, unchanged, after a JSON round trip', () => {
    const { save } = sampleSave()
    const result = parseSave(copy(save))
    expect(result).toStrictEqual({ ok: true, save })
  })

  it('refuses things that are not saves', () => {
    for (const input of [null, 42, 'save', [], {}, { format: 'other-game' }])
      expect(parseSave(input).ok).toBe(false)
  })

  it('refuses saves from a newer version of the app', () => {
    const save = { ...copy(sampleSave().save), version: SAVE_VERSION + 1 }
    expect(parseSave(save)).toStrictEqual({
      ok: false,
      reason: 'saved by a newer version of Isla Nube',
    })
  })

  it('names what is broken in a damaged world', () => {
    const breakages: [string, (w: Record<string, any>) => void][] = [
      ['rng', (w) => (w.rng = [1, 2, 3])],
      ['villager tavi', (w) => delete w.villagers.tavi],
      ['luma location', (w) => (w.villagers.luma.location = 'the moon')],
      ['mei food', (w) => (w.villagers.mei.needs.food = 'lots')],
      ['place quarry', (w) => delete w.places.quarry],
      ['structures', (w) => (w.structures = [{ id: 's1' }])],
      ['log entry', (w) => w.log.push({ type: 'action' })],
      ['tick', (w) => (w.tick = -5)],
    ]
    for (const [problem, breakIt] of breakages) {
      const save = copy(sampleSave().save)
      breakIt(save.world as unknown as Record<string, any>)
      expect(parseSave(save)).toStrictEqual({ ok: false, reason: `bad world: ${problem}` })
    }
  })

  it('refuses a bad speed setting', () => {
    const save = copy(sampleSave().save)
    save.settings.speed = 0
    expect(parseSave(save).ok).toBe(false)
  })
})
