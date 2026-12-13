import { describe, expect, it } from 'vitest'

import { createSave, parseSave } from '../storage/save-format.ts'
import { compactLog } from './compact.ts'
import { step } from './step.ts'
import { CALM, runHours, setTime, testWorld } from './test-utils.ts'
import { arriveVisitor, isVisitorSheltered, leaveVisitor, MAX_VISITOR_NAME } from './visitor.ts'
import { createWorld, type WorldState } from './world.ts'

function joined(): WorldState {
  const world = testWorld()
  expect(arriveVisitor(world, 'Pip', 'otter')).toEqual({ ok: true })
  return world
}

describe('arriving and leaving', () => {
  it('washes ashore at the Old Shipwreck, marked as the owner', () => {
    const world = joined()
    expect(world.visitor).toMatchObject({ name: 'Pip', look: 'otter', location: 'shipwreck' })
    expect(world.log.at(-1)).toMatchObject({ type: 'washed-ashore', name: 'Pip', owner: true })
  })

  it('refuses an empty name, a villager’s name, an unknown look and a second arrival', () => {
    const world = testWorld()
    expect(arriveVisitor(world, '   ', 'otter').ok).toBe(false)
    expect(arriveVisitor(world, 'coco', 'otter').ok).toBe(false)
    expect(arriveVisitor(world, 'Pip', 'dragon').ok).toBe(false)
    expect(world.visitor).toBeNull()
    arriveVisitor(world, 'Pip', 'otter')
    expect(arriveVisitor(world, 'Nim', 'fox').ok).toBe(false)
  })

  it('cuts a long name short', () => {
    const world = testWorld()
    arriveVisitor(world, 'x'.repeat(100), 'fox')
    expect(world.visitor?.name.length).toBeLessThanOrEqual(MAX_VISITOR_NAME)
  })

  it('can sail away again', () => {
    const world = joined()
    expect(leaveVisitor(world)).toEqual({ ok: true })
    expect(world.visitor).toBeNull()
    expect(world.log.at(-1)).toMatchObject({ type: 'sailed-away', owner: true })
    expect(leaveVisitor(world).ok).toBe(false)
  })
})

describe('living on the island', () => {
  it('gets hungry and tired like anyone', () => {
    const world = joined()
    step(world, {}, CALM)
    expect(world.visitor?.needs.food).toBeLessThan(60)
    expect(world.visitor?.needs.energy).toBeLessThan(70)
  })

  it('collapses when food runs out, then recovers', () => {
    const world = joined()
    world.visitor!.needs.food = 1
    step(world, {}, CALM)
    expect(world.visitor?.collapsedHours).toBeGreaterThan(0)
    expect(world.log.some((e) => e.type === 'visitor-collapsed')).toBe(true)
    runHours(world, 12)
    expect(world.visitor?.collapsedHours).toBe(0)
    expect(world.log.some((e) => e.type === 'visitor-recovered')).toBe(true)
  })

  it('does not count toward the goal of no one going hungry', () => {
    const world = joined()
    world.visitor!.needs.food = 5
    step(world, {}, CALM)
    expect(world.milestones.hungryToday).toBe(false)
  })

  it('is warmed by the fire in the Village on a cold night', () => {
    const world = joined()
    setTime(world, 22, 23)
    world.visitor!.location = 'village'
    world.structures.push({
      id: 's1',
      kind: 'fire',
      place: 'village',
      progress: 2,
      complete: true,
      builders: [],
      residents: [],
      lastWorkTick: -1,
      workersThisHour: 0,
    })
    world.stockpile.wood = 10
    for (const v of Object.values(world.villagers)) v.location = 'forest'
    step(world, {}, CALM)
    expect(world.fireLit).toBe(true)
    expect(isVisitorSheltered(world)).toBe(true)
  })

  it('leaves the six villagers exactly as they would have been', () => {
    const alone = createWorld(42)
    const visited = createWorld(42)
    arriveVisitor(visited, 'Pip', 'mouse')
    runHours(alone, 72, () => ({}), {})
    runHours(visited, 72, () => ({}), {})
    expect(visited.villagers).toEqual(alone.villagers)
    expect(visited.rng).toEqual(alone.rng)
  })
})

describe('saving the visitor', () => {
  it('survives a save and load, and the arrival is never trimmed', () => {
    const world = joined()
    const parsed = parseSave(
      JSON.parse(JSON.stringify(createSave(world, { speed: 1 }, 0))) as unknown,
    )
    expect(parsed.ok && parsed.save.world.visitor).toEqual(world.visitor)
    world.tick += 24 * 30
    expect(compactLog(world).some((e) => e.type === 'washed-ashore')).toBe(true)
  })

  it('upgrades a version 4 save, which had no visitor', () => {
    const save = createSave(testWorld(), { speed: 1 }, 0)
    const { visitor: _, ...world } = save.world
    const parsed = parseSave({ ...save, version: 4, world: { ...world, version: 4 } })
    expect(parsed.ok && parsed.save.world.visitor).toBeNull()
  })

  it('refuses a damaged visitor', () => {
    const save = createSave(joined(), { speed: 1 }, 0)
    save.world.visitor!.name = 'Coco'
    expect(parseSave(save)).toMatchObject({ ok: false, reason: 'bad world: visitor' })
  })
})
