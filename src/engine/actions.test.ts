import { describe, expect, it } from 'vitest'
import { parseAction } from './actions.ts'
import { triggerEvent } from './events.ts'
import { BREAKTHROUGHS_NEEDED } from './inventions.ts'
import { BUILD_COSTS, MAX_BUILDERS_PER_HOUR } from './structures.ts'
import { step } from './step.ts'
import { act, give, put, runHours, testWorld, CALM } from './test-utils.ts'

const reasons = (entries: ReturnType<typeof act>) =>
  entries.flatMap((e) => (e.type === 'rejected' ? [e.reason] : []))

describe('parseAction (the trust boundary)', () => {
  it('returns a clean copy of a valid action, without extra fields', () => {
    expect(parseAction({ type: 'move', to: 'river', sneaky: 'gold' })).toEqual({
      type: 'move',
      to: 'river',
    })
    expect(parseAction({ type: 'gather' })).toEqual({ type: 'gather' })
    expect(parseAction({ type: 'gather', resource: 'shells' })).toEqual({
      type: 'gather',
      resource: 'shells',
    })
  })

  it('drops zero amounts from trade offers', () => {
    expect(
      parseAction({ type: 'trade', with: 'mei', give: { shells: 2, food: 0 }, get: { food: 1 } }),
    ).toEqual({ type: 'trade', with: 'mei', give: { shells: 2 }, get: { food: 1 } })
  })

  it.each([
    null,
    'chop',
    42,
    {},
    { type: 'fly' },
    { type: 'move', to: 'the moon' },
    { type: 'gather', resource: 'gold' },
    { type: 'build', kind: 'castle' },
    { type: 'talk', with: 'the-creator' },
    { type: 'deposit', resource: 'wood', amount: -1 },
    { type: 'deposit', resource: 'wood', amount: 1.5 },
    { type: 'take', resource: 'wood', amount: '3' },
    { type: 'trade', with: 'mei', give: {}, get: {} },
    { type: 'trade', with: 'mei', give: { diamonds: 1 }, get: {} },
    { type: 'trade', with: 'mei', give: [1], get: {} },
  ])('rejects malformed input: %j', (input) => {
    expect(parseAction(input)).toBeNull()
  })

  it('logs malformed actions as rejected instead of crashing', () => {
    const world = testWorld()
    expect(reasons(act(world, 'bruno', { type: 'summon', what: 'gold' }))).toEqual(['invalid'])
  })
})

describe('harvesting', () => {
  it('moves resources from the place into the pocket', () => {
    const world = testWorld()
    put(world, 'bruno', 'forest')
    const before = world.places.forest.stock.wood ?? 0
    const entries = act(world, 'bruno', { type: 'chop' })
    expect(world.villagers.bruno.inventory.wood).toBe(2)
    expect(world.places.forest.stock.wood).toBe(before - 2)
    expect(entries.find((e) => e.type === 'action')).toMatchObject({ gained: { wood: 2 } })
  })

  it('only works where the resource exists', () => {
    const world = testWorld()
    expect(reasons(act(world, 'bruno', { type: 'chop' }))).toEqual(['nothing-here'])
  })

  it('cannot take more than is left', () => {
    const world = testWorld()
    put(world, 'mei', 'berry-fields')
    world.places['berry-fields'].stock.food = 1
    act(world, 'mei', { type: 'gather' })
    expect(world.villagers.mei.inventory.food).toBe(1)
    expect(reasons(act(world, 'mei', { type: 'gather' }))).toEqual(['depleted'])
    expect(world.places['berry-fields'].stock.food).toBe(0)
  })

  it('stops during a storm', () => {
    const world = testWorld()
    put(world, 'bruno', 'forest')
    triggerEvent(world, 'storm', 1)
    expect(reasons(act(world, 'bruno', { type: 'chop' }))).toEqual(['storm'])
  })
})

describe('moving', () => {
  it('takes hours, and walkers cannot act on the way', () => {
    const world = testWorld()
    act(world, 'luma', { type: 'move', to: 'pico-nube' }) // 3 hours away
    expect(world.villagers.luma.travel).toEqual({ to: 'pico-nube', hoursLeft: 2 })
    expect(act(world, 'luma', { type: 'chop' })).toEqual([])
    const arrival = act(world, 'luma', { type: 'idle' })
    expect(arrival).toContainEqual(expect.objectContaining({ type: 'arrived', villager: 'luma' }))
    expect(world.villagers.luma).toMatchObject({ location: 'pico-nube', travel: null })
  })

  it('rejects moving to where you already are', () => {
    expect(reasons(act(testWorld(), 'luma', { type: 'move', to: 'village' }))).toEqual([
      'already-there',
    ])
  })
})

describe('eating', () => {
  it('eats from the pocket first, then from the stockpile in the Village', () => {
    const world = testWorld()
    world.villagers.mei.needs.food = 40
    give(world, 'mei', { food: 1 })
    world.stockpile.food = 1
    act(world, 'mei', { type: 'eat' })
    expect(world.villagers.mei.inventory.food).toBe(0)
    expect(world.stockpile.food).toBe(1)
    act(world, 'mei', { type: 'eat' })
    expect(world.stockpile.food).toBe(0)
  })

  it('refuses when there is no food, or nobody is hungry', () => {
    const world = testWorld()
    world.villagers.mei.needs.food = 40
    expect(reasons(act(world, 'mei', { type: 'eat' }))).toEqual(['no-food'])
    world.villagers.mei.needs.food = 99
    give(world, 'mei', { food: 1 })
    expect(reasons(act(world, 'mei', { type: 'eat' }))).toEqual(['not-hungry'])
  })
})

describe('building', () => {
  it('pays for a house up front, then finishes after its hours of work', () => {
    const world = testWorld()
    const cost = BUILD_COSTS.house
    give(world, 'bruno', { wood: cost.wood })
    world.stockpile.stone = cost.stone
    // Bruno pays and starts alone.
    act(world, 'bruno', { type: 'build', kind: 'house' })
    expect(world.villagers.bruno.inventory.wood).toBe(0)
    expect(world.stockpile.stone).toBe(0)

    // Then three try to help each hour, but only two fit.
    const three = () => ({
      bruno: { type: 'build', kind: 'house' },
      mei: { type: 'build', kind: 'house' },
      coco: { type: 'build', kind: 'house' },
    })
    const hoursLeft = (cost.hours - 1) / MAX_BUILDERS_PER_HOUR
    runHours(world, Math.ceil(hoursLeft) - 1, three)
    expect(world.structures[0].complete).toBe(false)
    expect(world.log.some((e) => e.type === 'rejected' && e.reason === 'crowded')).toBe(true)

    const entries = step(world, three(), CALM)
    expect(world.structures[0].complete).toBe(true)
    expect(world.structures[0].residents).toHaveLength(2)
    expect(world.structures[0].residents).toContain('bruno')
    expect(world.villagers.bruno.homeId).toBe(world.structures[0].id)
    expect(entries).toContainEqual(expect.objectContaining({ type: 'structure-completed' }))
  })

  it('needs the materials, in the Village', () => {
    const world = testWorld()
    expect(reasons(act(world, 'bruno', { type: 'build', kind: 'house' }))).toEqual([
      'missing-materials',
    ])
    put(world, 'bruno', 'forest')
    expect(reasons(act(world, 'bruno', { type: 'build', kind: 'fire' }))).toEqual(['wrong-place'])
  })

  it('allows only one village fire', () => {
    const world = testWorld()
    world.stockpile.wood = 20
    runHours(world, BUILD_COSTS.fire.hours, () => ({ bruno: { type: 'build', kind: 'fire' } }))
    expect(world.structures).toHaveLength(1)
    expect(world.structures[0].complete).toBe(true)
    expect(reasons(act(world, 'bruno', { type: 'build', kind: 'fire' }))).toEqual(['already-built'])
  })
})

describe('the stockpile', () => {
  it('accepts deposits and allows taking what is there, only in the Village', () => {
    const world = testWorld()
    give(world, 'mei', { food: 5 })
    act(world, 'mei', { type: 'deposit', resource: 'food', amount: 3 })
    expect(world.stockpile.food).toBe(3)
    expect(reasons(act(world, 'tavi', { type: 'take', resource: 'food', amount: 4 }))).toEqual([
      'insufficient',
    ])
    act(world, 'tavi', { type: 'take', resource: 'food', amount: 3 })
    expect(world.villagers.tavi.inventory.food).toBe(3)
    put(world, 'mei', 'river')
    expect(reasons(act(world, 'mei', { type: 'deposit', resource: 'food', amount: 1 }))).toEqual([
      'wrong-place',
    ])
  })
})

describe('trading', () => {
  it('swaps goods when the other side accepts, and builds friendship', () => {
    const world = testWorld()
    give(world, 'tavi', { shells: 3 })
    give(world, 'mei', { food: 1 })
    const entries = act(world, 'tavi', {
      type: 'trade',
      with: 'mei',
      give: { shells: 3 },
      get: { food: 1 },
    })
    expect(entries).toContainEqual(
      expect.objectContaining({ type: 'trade', from: 'tavi', to: 'mei' }),
    )
    expect(world.villagers.tavi.inventory).toMatchObject({ shells: 0, food: 1 })
    expect(world.villagers.mei.inventory).toMatchObject({ shells: 3, food: 0 })
    expect(world.relationships.mei.tavi).toBe(3)
  })

  it('is declined when the deal is unfair, and that stings a little', () => {
    const world = testWorld()
    give(world, 'tavi', { shells: 1 })
    give(world, 'bruno', { stone: 5 })
    const entries = act(world, 'tavi', {
      type: 'trade',
      with: 'bruno',
      give: { shells: 1 },
      get: { stone: 5 },
    })
    expect(reasons(entries)).toEqual(['declined'])
    expect(world.villagers.bruno.inventory.stone).toBe(5)
    expect(world.relationships.tavi.bruno).toBe(-1)
  })

  it('cannot offer goods you do not have', () => {
    const world = testWorld()
    give(world, 'mei', { food: 1 })
    expect(
      reasons(
        act(world, 'tavi', { type: 'trade', with: 'mei', give: { shells: 9 }, get: { food: 1 } }),
      ),
    ).toEqual(['insufficient'])
  })

  it('lets a custom judge (an AI brain, later) answer the offer', () => {
    const world = testWorld()
    give(world, 'tavi', { shells: 10 })
    give(world, 'mei', { food: 1 })
    const entries = step(
      world,
      { tavi: { type: 'trade', with: 'mei', give: { shells: 10 }, get: { food: 1 } } },
      { ...CALM, acceptTrade: () => false },
    )
    expect(reasons(entries)).toEqual(['declined'])
  })
})

describe('talking and performing', () => {
  it('talking makes both sides like each other more', () => {
    const world = testWorld()
    act(world, 'coco', { type: 'talk', with: 'luma' })
    expect(world.relationships.coco.luma).toBe(2)
    expect(world.relationships.luma.coco).toBe(2)
  })

  it('cannot talk to someone who is elsewhere', () => {
    const world = testWorld()
    put(world, 'luma', 'pico-nube')
    expect(reasons(act(world, 'coco', { type: 'talk', with: 'luma' }))).toEqual([
      'target-unavailable',
    ])
  })

  it('a performance for the whole Village becomes a festival, once per day', () => {
    const world = testWorld()
    const first = act(world, 'coco', { type: 'perform' })
    expect(first).toContainEqual(expect.objectContaining({ type: 'performance', festival: true }))
    expect(world.milestones.festivals).toHaveLength(1)
    const second = act(world, 'coco', { type: 'perform' })
    expect(second).toContainEqual(expect.objectContaining({ type: 'performance', festival: false }))
  })
})

describe('exploring and inventing', () => {
  it('a long enough climb reaches the summit of Pico Nube', () => {
    const world = testWorld()
    put(world, 'luma', 'pico-nube')
    for (let i = 0; i < 500 && world.milestones.summitReachedBy.length === 0; i++) {
      world.villagers.luma.needs.energy = 80
      act(world, 'luma', { type: 'explore' })
    }
    expect(world.milestones.summitReachedBy).toEqual(['luma'])
    expect(world.villagers.luma.stats.climbHours).toBeGreaterThan(0)
  })

  it('exploring needs energy', () => {
    const world = testWorld()
    world.villagers.luma.needs.energy = 10
    expect(reasons(act(world, 'luma', { type: 'explore' }))).toEqual(['too-tired'])
  })

  it('inventing uses materials and, eventually, makes a fishing net that works', () => {
    const world = testWorld()
    put(world, 'gizmo', 'workshop')
    give(world, 'gizmo', { wood: 200, stone: 200 })
    for (let i = 0; i < 200 && world.milestones.inventions.length === 0; i++) {
      world.villagers.gizmo.needs = { food: 80, warmth: 80, happiness: 50, energy: 80 }
      act(world, 'gizmo', { type: 'invent' })
    }
    expect(world.milestones.inventions[0]).toMatchObject({ id: 'fishing-net', by: 'gizmo' })
    expect(world.villagers.gizmo.inventory.wood).toBeLessThan(200 - BREAKTHROUGHS_NEEDED + 1)

    put(world, 'mei', 'river')
    world.villagers.mei.needs = { food: 80, warmth: 80, happiness: 50, energy: 80 }
    world.villagers.mei.collapsedHours = 0
    act(world, 'mei', { type: 'fish' })
    expect(world.villagers.mei.inventory.food).toBe(3)
  })

  it('inventing needs the workshop and materials', () => {
    const world = testWorld()
    expect(reasons(act(world, 'gizmo', { type: 'invent' }))).toEqual(['wrong-place'])
    put(world, 'gizmo', 'workshop')
    expect(reasons(act(world, 'gizmo', { type: 'invent' }))).toEqual(['missing-materials'])
  })
})
