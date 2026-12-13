import { describe, expect, it } from 'vitest'
import { EVENTS, GLOWING_STONE_BONUS, isEventActive, triggerEvent } from './events.ts'
import { PLACES } from './places.ts'
import { step } from './step.ts'
import { act, CALM, runHours, setTime, testWorld } from './test-utils.ts'
import { createWorld } from './world.ts'
import {
  fadeFaith,
  feel,
  SKEPTIC_MOST,
  offerPrayers,
  performMiracle,
  PRAYER_DAYS,
  PRAYER_HOUR,
  REPEAT_DAYS,
  setPrayerWords,
  SILENCE_DAYS,
} from './miracles.ts'
import { VILLAGER_IDS } from './cast.ts'
import { BUILD_COSTS } from './structures.ts'
import {
  CHURCH_BELIEVERS,
  GATHERING_EVERY_DAYS,
  GATHERING_HOUR,
  hasBuilt,
  holdGathering,
  priest,
} from './worship.ts'
import { checkProphecies, PROPHECIES, prophesy } from './prophecies.ts'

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

describe('miracles', () => {
  it('ends the drought with rain and the storm with calm, and refuses when pointless', () => {
    const world = createWorld(1)
    expect(performMiracle(world, 'rain')).toStrictEqual({
      ok: false,
      reason: 'there is no drought',
    })
    expect(performMiracle(world, 'calm').ok).toBe(false)
    triggerEvent(world, 'drought', 3)
    triggerEvent(world, 'storm', 3)
    expect(performMiracle(world, 'rain').ok).toBe(true)
    expect(performMiracle(world, 'calm').ok).toBe(true)
    expect(world.activeEvents).toStrictEqual([])
    expect(world.log.at(-1)).toMatchObject({ type: 'event-ended', owner: true })
  })

  it('fills the berry bushes, within a limit', () => {
    const world = createWorld(1)
    world.places['berry-fields'].stock.food = 55
    expect(performMiracle(world, 'harvest').ok).toBe(true)
    expect(world.places['berry-fields'].stock.food).toBe(80)
    expect(performMiracle(world, 'harvest').ok).toBe(false)
  })

  it('burns stored wood first, then trees, and never harms a villager', () => {
    const world = createWorld(1)
    world.stockpile.wood = 4
    const before = JSON.stringify(world.villagers)
    performMiracle(world, 'lightning')
    expect(world.stockpile.wood).toBe(0)
    const trees = world.places.forest.stock.wood!
    performMiracle(world, 'lightning')
    expect(world.places.forest.stock.wood).toBe(trees - 10)
    expect(JSON.stringify(world.villagers)).toBe(before)
  })
})

describe('faith', () => {
  it('rises with a miracle, half as much for the skeptic, and is marked as the owner\u2019s', () => {
    const world = createWorld(1)
    world.places['berry-fields'].stock.food = 0
    performMiracle(world, 'harvest')
    expect(world.faith.levels.mei).toBe(38)
    expect(world.faith.levels.luma).toBe(14)
    expect(world.log.at(-1)).toMatchObject({ type: 'miracle', owner: true })
  })

  it('is not raised again by the same miracle soon after, but cruelty always counts', () => {
    const world = createWorld(1)
    world.places['berry-fields'].stock.food = 0
    performMiracle(world, 'harvest')
    performMiracle(world, 'harvest')
    expect(world.faith.levels.mei).toBe(38)
    performMiracle(world, 'lightning')
    performMiracle(world, 'lightning')
    expect(world.faith.levels.mei).toBe(18)

    world.tick += REPEAT_DAYS * 24
    world.places['berry-fields'].stock.food = 0
    performMiracle(world, 'harvest')
    expect(world.faith.levels.mei).toBe(26)
  })

  it('fades only after a long silence, and never on an untouched island', () => {
    const untouched = createWorld(1)
    untouched.tick += 100 * 24
    fadeFaith(untouched)
    expect(untouched.faith.levels.mei).toBe(30)

    const world = createWorld(1)
    performMiracle(world, 'lightning')
    world.tick += (SILENCE_DAYS - 1) * 24
    fadeFaith(world)
    expect(world.faith.levels.mei).toBe(20)
    world.tick += 24
    fadeFaith(world)
    expect(world.faith.levels.mei).toBe(19)
  })
})

describe('prayers', () => {
  const believer = () => {
    const world = createWorld(1)
    performMiracle(world, 'lightning')
    for (const id of VILLAGER_IDS) world.faith.levels[id] = 30
    world.faith.levels.luma = 10
    world.villagers.mei.needs.food = 20
    return world
  }

  it('come from believers in need, never on an untouched island', () => {
    const untouched = createWorld(1)
    untouched.villagers.mei.needs.food = 20
    offerPrayers(untouched)
    expect(untouched.faith.prayers).toStrictEqual([])

    const world = believer()
    world.villagers.luma.needs.food = 20
    offerPrayers(world)
    offerPrayers(world)
    expect(world.faith.prayers.map((p) => [p.from, p.need])).toStrictEqual([['mei', 'food']])
    expect(world.log.at(-1)).toMatchObject({ type: 'prayed', owner: true })
  })

  it('are answered by the matching miracle, even when the bushes are full', () => {
    const world = believer()
    offerPrayers(world)
    world.places['berry-fields'].stock.food = 80
    expect(performMiracle(world, 'harvest').ok).toBe(true)
    expect(world.faith.prayers[0]?.state).toBe('answered')
    expect(world.faith.levels.mei).toBe(48)
    expect(world.faith.levels.bruno).toBe(38)
  })

  it('lapse when left waiting, which costs faith', () => {
    const world = believer()
    offerPrayers(world)
    world.villagers.mei.needs.food = 80
    world.tick += PRAYER_DAYS * 24
    offerPrayers(world)
    expect(world.faith.prayers[0]?.state).toBe('unanswered')
    expect(world.faith.levels.mei).toBe(26)
  })

  it('closes a weather prayer without penalty once the weather ends by itself', () => {
    const world = believer()
    world.villagers.mei.needs.food = 80
    triggerEvent(world, 'storm', 1)
    offerPrayers(world)
    const before = { ...world.faith.levels }
    world.activeEvents = []
    world.tick += 24
    offerPrayers(world)
    expect(world.faith.prayers.every((p) => p.state === 'passed')).toBe(true)
    expect(world.faith.levels).toStrictEqual(before)
  })

  it('takes the villager\u2019s own words only while fresh', () => {
    const world = believer()
    offerPrayers(world)
    expect(setPrayerWords(world, 'mei', '  Feed us,\nplease. ').ok).toBe(true)
    expect(world.faith.prayers[0]?.text).toBe('Feed us, please.')
    expect(setPrayerWords(world, 'mei', 7).ok).toBe(false)
    world.tick += 48
    expect(setPrayerWords(world, 'mei', 'late').ok).toBe(false)
  })

  it('are offered in the evening as the island runs', () => {
    const world = believer()
    setTime(world, 1, PRAYER_HOUR - 1)
    world.villagers.mei.needs.food = 20
    step(world, {}, CALM)
    expect(world.faith.prayers.map((p) => p.from)).toContain('mei')
  })
})

describe('prophecies', () => {
  const storm = (world: ReturnType<typeof createWorld>) => {
    triggerEvent(world, 'storm', 1)
    checkProphecies(world)
  }

  it('lifts faith when it comes true, and counts as the Creator acting', () => {
    const world = createWorld(1)
    expect(prophesy(world, 'storm').ok).toBe(true)
    expect(world.faith.lastActTick).toBe(world.tick)
    storm(world)
    expect(world.faith.prophecies[0]?.state).toBe('fulfilled')
    expect(world.faith.levels.mei).toBe(40)
    expect(world.faith.levels.luma).toBe(15)
    expect(world.log.at(-1)).toMatchObject({ type: 'prophecy-fulfilled', owner: true })
  })

  it('breaks when time runs out, and costs faith', () => {
    const world = createWorld(1)
    prophesy(world, 'stranger')
    world.tick += PROPHECIES.stranger.days * 24
    checkProphecies(world)
    expect(world.faith.prophecies[0]?.state).toBe('broken')
    expect(world.faith.levels.mei).toBe(18)
  })

  it('reads a promise of fair weather the other way round', () => {
    const calm = createWorld(1)
    prophesy(calm, 'fair')
    calm.tick += 3 * 24
    checkProphecies(calm)
    expect(calm.faith.prophecies[0]?.state).toBe('fulfilled')

    const stormy = createWorld(1)
    prophesy(stormy, 'fair')
    storm(stormy)
    expect(stormy.faith.prophecies[0]?.state).toBe('broken')
  })

  it('refuses a repeat, too many at once, or a storm already blowing', () => {
    const world = createWorld(1)
    prophesy(world, 'house')
    expect(prophesy(world, 'house').ok).toBe(false)
    prophesy(world, 'summit')
    prophesy(world, 'festival')
    expect(prophesy(world, 'stranger').ok).toBe(false)
    const windy = createWorld(1)
    triggerEvent(windy, 'storm', 1)
    expect(prophesy(windy, 'storm').ok).toBe(false)
  })

  it('is settled as the island runs', () => {
    const world = testWorld()
    prophesy(world, 'stranger')
    runHours(world, PROPHECIES.stranger.days * 24)
    expect(world.faith.prophecies[0]?.state).toBe('broken')
  })
})

describe('worship', () => {
  const faithful = (count = 6) => {
    const world = testWorld()
    world.faith.lastActTick = world.tick
    for (const id of VILLAGER_IDS.slice(0, count)) world.faith.levels[id] = 60
    world.stockpile.wood = 100
    world.stockpile.stone = 100
    return world
  }
  const build = (world: ReturnType<typeof testWorld>, kind: 'shrine' | 'church', hours: number) => {
    for (let i = 0; i < hours; i++) act(world, 'bruno', { type: 'build', kind })
  }

  it('lets a believer build a shrine, and nobody on an untouched island', () => {
    const untouched = testWorld()
    untouched.faith.levels.bruno = 90
    untouched.stockpile.wood = 100
    untouched.stockpile.stone = 100
    build(untouched, 'shrine', 1)
    expect(untouched.structures).toStrictEqual([])

    const world = faithful()
    build(world, 'shrine', BUILD_COSTS.shrine.hours)
    expect(hasBuilt(world, 'shrine')).toBe(true)
    expect(world.stockpile.wood).toBe(100 - BUILD_COSTS.shrine.wood)
    expect(world.log.find((e) => e.type === 'structure-completed')).toMatchObject({ owner: true })
  })

  it('needs a shrine and enough believers before a church, and only one of each', () => {
    const few = faithful(2)
    build(few, 'shrine', BUILD_COSTS.shrine.hours)
    build(few, 'church', 1)
    expect(few.structures).toHaveLength(1)

    const world = faithful(CHURCH_BELIEVERS)
    build(world, 'church', 1)
    expect(world.structures).toStrictEqual([])
    build(world, 'shrine', BUILD_COSTS.shrine.hours + 1)
    build(world, 'church', 1)
    expect(world.structures.map((s) => s.kind)).toStrictEqual(['shrine', 'church'])
  })

  it('gathers believers in the Village, with Coco as priest, and only on its days', () => {
    const world = faithful()
    build(world, 'shrine', BUILD_COSTS.shrine.hours)
    world.structures.push({ ...world.structures[0]!, id: 'c', kind: 'church' })
    expect(priest(world)).toBe('coco')

    setTime(world, GATHERING_EVERY_DAYS, GATHERING_HOUR)
    holdGathering(world)
    expect(world.log.at(-1)).toMatchObject({ type: 'gathering', leader: 'coco', owner: true })
    expect(world.faith.levels.mei).toBe(62)

    const length = world.log.length
    setTime(world, GATHERING_EVERY_DAYS + 1, GATHERING_HOUR)
    holdGathering(world)
    expect(world.log).toHaveLength(length)
  })
})

describe('the limits of faith', () => {
  it('grows half as fast once firm, and never fully wins the skeptic', () => {
    const world = createWorld(1)
    world.faith.levels.mei = 70
    for (let i = 0; i < 50; i++) feel(world, 'luma', 10)
    feel(world, 'mei', 10)
    expect(world.faith.levels.mei).toBe(75)
    expect(world.faith.levels.luma).toBe(SKEPTIC_MOST)
    feel(world, 'mei', -10)
    expect(world.faith.levels.mei).toBe(65)
  })
})
