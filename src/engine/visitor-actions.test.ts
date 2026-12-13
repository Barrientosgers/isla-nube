import { describe, expect, it } from 'vitest'

import { lastResult, whoIsHere, workHere } from '../sim/newcomer.ts'
import { step } from './step.ts'
import { CALM, give, put, testWorld } from './test-utils.ts'
import { arriveVisitor } from './visitor.ts'
import type { WorldState } from './world.ts'

function joined(): WorldState {
  const world = testWorld()
  arriveVisitor(world, 'Pip', 'otter')
  return world
}

const act = (world: WorldState, visitor: unknown) => step(world, {}, { ...CALM, visitor })

describe('what the visitor does', () => {
  it('walks to another place, and arrives', () => {
    const world = joined()
    act(world, { type: 'move', to: 'village' })
    while (world.visitor?.travel) step(world, {}, CALM)
    expect(world.visitor?.location).toBe('village')
  })

  it('gathers what grows where they stand, out of the same stock as everyone', () => {
    const world = joined()
    world.visitor!.location = 'berry-fields'
    expect(workHere(world)).toContain('gather')
    const before = world.places['berry-fields'].stock.food ?? 0
    act(world, { type: 'gather' })
    const got = world.visitor!.inventory.food
    expect(got).toBeGreaterThan(0)
    expect(world.places['berry-fields'].stock.food).toBe(before - got)
    expect(world.log.some((e) => e.type === 'visitor-action' && e.owner)).toBe(true)
  })

  it('cannot do what a villager cannot, or what only villagers do', () => {
    const world = joined()
    act(world, { type: 'mine' })
    expect(lastResult(world.log)).toBe('There is nothing to get here.')
    const entries = world.log.length
    act(world, { type: 'build', kind: 'house' })
    act(world, { type: 'take', resource: 'food', amount: 99 })
    act(world, 'nonsense')
    expect(world.log.slice(entries).some((e) => e.type.startsWith('visitor-action'))).toBe(false)
    expect(world.structures).toEqual([])
  })

  it('can give a gift to someone standing there', () => {
    const world = joined()
    put(world, 'mei', 'shipwreck')
    world.visitor!.inventory.food = 2
    expect(whoIsHere(world)).toContain('mei')
    act(world, { type: 'trade', with: 'mei', give: { food: 2 }, get: {} })
    expect(world.villagers.mei.inventory.food).toBe(2)
    expect(world.visitor!.inventory.food).toBe(0)
  })

  it('is turned down on an unfair trade, or for goods they do not have', () => {
    const world = joined()
    put(world, 'tavi', 'shipwreck')
    give(world, 'tavi', { shells: 20 })
    world.visitor!.inventory.wood = 1
    act(world, { type: 'trade', with: 'tavi', give: { wood: 1 }, get: { shells: 20 } })
    expect(lastResult(world.log)).toBe('They did not think it was a fair trade.')
    act(world, { type: 'trade', with: 'tavi', give: { wood: 9 }, get: {} })
    expect(lastResult(world.log)).toBe('One of you does not have that much.')
    expect(world.villagers.tavi.inventory.shells).toBe(20)
  })

  it('cannot trade with someone who is elsewhere', () => {
    const world = joined()
    put(world, 'mei', 'quarry')
    world.visitor!.inventory.food = 1
    act(world, { type: 'trade', with: 'mei', give: { food: 1 }, get: {} })
    expect(lastResult(world.log)).toBe('They are no longer here.')
  })
})
