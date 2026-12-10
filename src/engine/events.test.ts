import { describe, expect, it } from 'vitest'
import { EVENTS, GLOWING_STONE_BONUS, isEventActive, triggerEvent } from './events.ts'
import { PLACES } from './places.ts'
import { step } from './step.ts'
import { CALM, runHours, setTime, testWorld } from './test-utils.ts'
import { createWorld } from './world.ts'

describe('random events', () => {
  it('a storm lasts its days and then ends', () => {
    const world = testWorld()
    expect(triggerEvent(world, 'storm', 1)).toBe(true)
    expect(isEventActive(world, 'storm')).toBe(true)
    expect(triggerEvent(world, 'storm')).toBe(false)
    runHours(world, 23)
    expect(isEventActive(world, 'storm')).toBe(true)
    // The 24th hour of storm ends it.
    const entries = step(world, {}, CALM)
    expect(entries).toContainEqual(expect.objectContaining({ type: 'event-ended', event: 'storm' }))
    expect(isEventActive(world, 'storm')).toBe(false)
  })

  it('a drought stops food from growing back, but not wood', () => {
    const world = testWorld()
    setTime(world, 8, 23) // summer, an hour before midnight
    world.places['berry-fields'].stock.food = 10
    world.places.forest.stock.wood = 10
    triggerEvent(world, 'drought', 3)
    step(world, {}, CALM)
    expect(world.places['berry-fields'].stock.food).toBe(10)
    expect(world.places.forest.stock.wood).toBe(14)
  })

  it('food grows back each night when there is no drought, up to a maximum', () => {
    const world = testWorld()
    setTime(world, 8, 23)
    world.places['berry-fields'].stock.food = 10
    step(world, {}, CALM)
    const berries = PLACES['berry-fields'].sources[0]
    expect(world.places['berry-fields'].stock.food).toBe(10 + berries.regrowPerDay.summer)
    world.places['berry-fields'].stock.food = 59
    runHours(world, 24)
    expect(world.places['berry-fields'].stock.food).toBe(PLACES['berry-fields'].sources[0].max)
  })

  it('glowing stones add stone to the quarry, even above its usual maximum', () => {
    const world = testWorld()
    triggerEvent(world, 'glowing-stones')
    expect(world.places.quarry.stock.stone).toBe(100 + GLOWING_STONE_BONUS)
  })

  it('a stranger is a one-off: logged, but not an ongoing event', () => {
    const world = testWorld()
    triggerEvent(world, 'stranger')
    expect(world.activeEvents).toEqual([])
    expect(world.log.at(-1)).toMatchObject({ type: 'event-started', event: 'stranger' })
  })

  it('daily rolls happen over time, and are the same for the same seed', () => {
    const started = (seed: number) => {
      const world = createWorld(seed)
      for (let i = 0; i < 24 * 112; i++) step(world)
      return world.log.flatMap((e) => (e.type === 'event-started' ? [`${e.tick}:${e.event}`] : []))
    }
    const a = started(9)
    expect(a.length).toBeGreaterThan(0)
    expect(started(9)).toEqual(a)
  })

  it('describes every event', () => {
    for (const info of Object.values(EVENTS)) expect(info.description.length).toBeGreaterThan(0)
  })
})
