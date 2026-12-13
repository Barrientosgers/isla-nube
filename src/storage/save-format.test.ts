import { describe, expect, it } from 'vitest'
import { fastForward } from '../brains/runner.ts'
import {
  addReflection,
  createWorld,
  emptyMinds,
  performMiracle,
  sendWhisper,
  setPlan,
  WORLD_VERSION,
} from '../engine/index.ts'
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

describe('save version 2: minds', () => {
  /** What a version 1 save looked like: no minds, and both versions set to 1. */
  function version1Save() {
    const { save } = sampleSave()
    const old = copy(save) as unknown as Record<string, unknown> & {
      world: Record<string, unknown>
    }
    old.version = 1
    old.world.version = 1
    delete old.world.minds
    return old
  }

  it('upgrades a version 1 save, giving every villager an empty mind', () => {
    const old = version1Save()
    const result = parseSave(old)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.save.version).toBe(SAVE_VERSION)
    expect(result.save.world.version).toBe(WORLD_VERSION)
    expect(result.save.world.minds).toStrictEqual(emptyMinds())
  })

  it('leaves everything else in an upgraded save exactly as it was', () => {
    const { save } = sampleSave()
    const result = parseSave(version1Save())
    expect(result.ok && result.save.world).toStrictEqual(save.world)
    expect(result.ok && result.save.settings).toStrictEqual(save.settings)
  })

  it('keeps plans and diaries through save and load', () => {
    const world = createWorld(5)
    setPlan(world, 'mei', { focus: 'food', target: 'bruno', why: 'He skipped lunch.' })
    addReflection(world, 'mei', 'Bruno shared his wood.')
    const result = parseSave(copy(createSave(world, { speed: 1 }, 1)))
    expect(result.ok && result.save.world.minds.mei).toStrictEqual(world.minds.mei)
  })

  it('refuses a damaged mind and names the villager', () => {
    const { save } = sampleSave()
    const badPlan = copy(save)
    badPlan.world.minds.mei.plan = { day: 1, focus: 'conquer' as never, target: null, why: '' }
    expect(parseSave(badPlan)).toStrictEqual({ ok: false, reason: 'bad world: mind of mei' })

    const badDiary = copy(save) as unknown as {
      world: { minds: Record<string, { memories: unknown }> }
    }
    badDiary.world.minds.coco!.memories = [{ tick: 1, kind: 'gossip', text: 'x' }]
    expect(parseSave(badDiary)).toStrictEqual({ ok: false, reason: 'bad world: diary of coco' })
  })

  it('refuses a version 2 save with no minds at all', () => {
    const { save } = sampleSave()
    const broken = copy(save) as unknown as { world: Record<string, unknown> }
    delete broken.world.minds
    expect(parseSave(broken)).toStrictEqual({ ok: false, reason: 'bad world: minds' })
  })
})

describe('save version 3: whispers and diary days', () => {
  /** A version 2 save: minds without whispers, diary entries without a day. */
  function version2Save() {
    const world = createWorld(5)
    world.tick = 25 // 01:00 on day 2
    addReflection(world, 'mei', 'A quiet first day.')
    const old = copy(createSave(world, { speed: 1 }, 1)) as unknown as {
      version: number
      world: { version: number; minds: Record<string, Record<string, unknown>> }
    }
    old.version = 2
    old.world.version = 2
    for (const mind of Object.values(old.world.minds)) delete mind.whispers
    for (const m of old.world.minds.mei!.memories as Record<string, unknown>[]) delete m.day
    return { world, old }
  }

  it('upgrades a version 2 save, working out which day each diary entry is about', () => {
    const { world, old } = version2Save()
    const result = parseSave(old)
    expect(result.ok && result.save.world).toStrictEqual(world)
    expect(result.ok && result.save.world.minds.mei.memories[0]?.day).toBe(1)
  })

  it('keeps whispers through save and load', () => {
    const world = createWorld(5)
    sendWhisper(world, 'tavi', 'Bruno hides shells.')
    const result = parseSave(copy(createSave(world, { speed: 1 }, 1)))
    expect(result.ok && result.save.world.minds.tavi.whispers).toStrictEqual(
      world.minds.tavi.whispers,
    )
  })

  it('refuses a damaged whisper and names the villager', () => {
    const world = createWorld(5)
    sendWhisper(world, 'tavi', 'Bruno hides shells.')
    const bad = copy(createSave(world, { speed: 1 }, 1))
    bad.world.minds.tavi.whispers[0]!.stance = 'unsure' as never
    expect(parseSave(bad)).toStrictEqual({ ok: false, reason: 'bad world: whispers to tavi' })
  })
})

describe('save version 4: faith', () => {
  it('upgrades a version 3 save with untouched faith', () => {
    const world = createWorld(5)
    const old = copy(createSave(world, { speed: 1 }, 1)) as unknown as {
      version: number
      world: Record<string, unknown>
    }
    old.version = 3
    old.world.version = 3
    delete old.world.faith
    const result = parseSave(old)
    expect(result.ok && result.save.world).toStrictEqual(world)
  })

  it('keeps faith through save and load, and refuses a damaged one', () => {
    const world = createWorld(5)
    performMiracle(world, 'lightning')
    const save = copy(createSave(world, { speed: 1 }, 1))
    const result = parseSave(save)
    expect(result.ok && result.save.world.faith).toStrictEqual(world.faith)
    save.world.faith.levels.mei = 'devout' as never
    expect(parseSave(save)).toStrictEqual({ ok: false, reason: 'bad world: faith' })
  })
})
