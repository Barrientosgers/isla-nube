import { describe, expect, it } from 'vitest'
import { COLLAPSE } from './needs.ts'
import { step } from './step.ts'
import { CALM, act, put, runHours, setTime, testWorld } from './test-utils.ts'

describe('needs', () => {
  it('food drops faster awake than asleep', () => {
    const world = testWorld()
    act(world, 'bruno', { type: 'idle' })
    expect(world.villagers.bruno.needs.food).toBe(78)
    act(world, 'bruno', { type: 'sleep' })
    expect(world.villagers.bruno.needs.food).toBe(77)
  })

  it('sleep restores energy; being awake uses it', () => {
    const world = testWorld()
    act(world, 'bruno', { type: 'sleep' })
    expect(world.villagers.bruno.needs.energy).toBe(90)
    act(world, 'bruno', { type: 'idle' })
    expect(world.villagers.bruno.needs.energy).toBe(87)
  })

  it('keeps every need between 0 and 100', () => {
    const world = testWorld()
    world.villagers.bruno.needs.energy = 98
    act(world, 'bruno', { type: 'sleep' })
    expect(world.villagers.bruno.needs.energy).toBe(100)
  })

  it('a winter night outdoors is dangerous: villagers collapse from cold', () => {
    const world = testWorld()
    setTime(world, 22, 18) // first day of winter, after sunset
    put(world, 'luma', 'pico-nube')
    let collapsed = false
    for (let h = 0; h < 24 && !collapsed; h++) {
      const entries = step(world, {}, CALM)
      collapsed = entries.some((e) => e.type === 'collapsed' && e.villager === 'luma')
    }
    expect(collapsed).toBe(true)
    expect(world.villagers.luma.collapsedHours).toBeGreaterThan(0)
    expect(world.villagers.luma.needs.warmth).toBeGreaterThanOrEqual(COLLAPSE.recoverTo.warmth - 10)
  })

  it('a finished house keeps its residents warm in winter', () => {
    const world = testWorld()
    world.structures.push({
      id: 's1',
      kind: 'house',
      place: 'village',
      progress: 24,
      complete: true,
      builders: ['bruno'],
      residents: ['bruno'],
      lastWorkTick: -1,
      workersThisHour: 0,
    })
    world.villagers.bruno.homeId = 's1'
    setTime(world, 22, 20)
    world.villagers.bruno.needs.warmth = 50
    act(world, 'bruno', { type: 'sleep' })
    expect(world.villagers.bruno.needs.warmth).toBe(54)
  })

  it('the village fire burns stockpile wood at night and warms those without a home', () => {
    const world = testWorld()
    world.structures.push({
      id: 's1',
      kind: 'fire',
      place: 'village',
      progress: 2,
      complete: true,
      builders: ['bruno'],
      residents: [],
      lastWorkTick: -1,
      workersThisHour: 0,
    })
    world.stockpile.wood = 1
    setTime(world, 22, 20) // a winter night
    world.villagers.mei.needs.warmth = 50
    step(world, {}, CALM)
    expect(world.fireLit).toBe(true)
    expect(world.stockpile.wood).toBe(0)
    expect(world.villagers.mei.needs.warmth).toBe(54)

    // One wood lasts two hours; then the fire goes out.
    step(world, {}, CALM)
    expect(world.fireLit).toBe(true)
    const entries = step(world, {}, CALM)
    expect(world.fireLit).toBe(false)
    expect(entries).toContainEqual(expect.objectContaining({ type: 'fire-out' }))
  })

  it('the fire is not lit on mild spring and summer nights (no wasted wood)', () => {
    const world = testWorld()
    world.structures.push({
      id: 's1',
      kind: 'fire',
      place: 'village',
      progress: 2,
      complete: true,
      builders: ['bruno'],
      residents: [],
      lastWorkTick: -1,
      workersThisHour: 0,
    })
    world.stockpile.wood = 10
    setTime(world, 2, 22) // a spring night
    step(world, {}, CALM)
    expect(world.fireLit).toBe(false)
    expect(world.stockpile.wood).toBe(10)
  })

  it('hunger collapse costs half a day and some happiness, then the villager recovers', () => {
    const world = testWorld()
    world.villagers.tavi.needs.food = 1
    const entries = act(world, 'tavi', { type: 'idle' })
    expect(entries).toContainEqual({
      tick: 6,
      type: 'collapsed',
      villager: 'tavi',
      cause: 'hunger',
    })
    const v = world.villagers.tavi
    expect(v.collapsedHours).toBe(COLLAPSE.hours.hunger)
    expect(v.needs.food).toBe(COLLAPSE.recoverTo.food)
    expect(v.needs.happiness).toBeLessThan(40)

    // Collapsed villagers cannot act...
    expect(act(world, 'tavi', { type: 'chop' }).some((e) => e.type === 'action')).toBe(false)
    // ...and get back up after the full period.
    runHours(world, COLLAPSE.hours.hunger - 2)
    expect(v.collapsedHours).toBe(1)
    const back = step(world, {}, CALM)
    expect(back).toContainEqual(expect.objectContaining({ type: 'recovered', villager: 'tavi' }))
  })

  it('a hungry villager breaks the no-hunger streak for the day', () => {
    const world = testWorld()
    setTime(world, 2, 0)
    runHours(world, 24)
    expect(world.milestones.noHungerStreak).toBe(1)
    world.villagers.mei.needs.food = 15
    runHours(world, 24)
    expect(world.milestones.noHungerStreak).toBe(0)
  })
})
