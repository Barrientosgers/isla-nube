import { describe, expect, it } from 'vitest'

import { arriveVisitor } from '../engine/index.ts'
import { setTime, testWorld } from '../engine/test-utils.ts'
import { fastForward } from './runner.ts'
import { careForVisitor } from './visitor-rule.ts'

function joined() {
  const world = testWorld()
  arriveVisitor(world, 'Pip', 'otter')
  setTime(world, 1, 10)
  return world
}

describe('a visitor left to themselves', () => {
  it('stays put when nothing is needed', () => {
    expect(careForVisitor(joined())).toBeUndefined()
  })

  it('eats what they carry, and otherwise goes looking for food', () => {
    const world = joined()
    world.visitor!.needs.food = 30
    world.visitor!.inventory.food = 1
    expect(careForVisitor(world)).toEqual({ type: 'eat' })
    world.visitor!.inventory.food = 0
    expect(['move', 'gather', 'fish']).toContain(careForVisitor(world)?.type)
  })

  it('heads to the Village at night and sleeps there', () => {
    const world = joined()
    setTime(world, 1, 23)
    expect(careForVisitor(world)).toEqual({ type: 'move', to: 'village' })
    world.visitor!.location = 'village'
    expect(careForVisitor(world)).toEqual({ type: 'sleep' })
  })

  it('gets through two weeks of time away without going hungry to collapse', () => {
    const world = joined()
    fastForward(world, 24 * 14)
    const starved = world.log.filter((e) => e.type === 'visitor-collapsed' && e.cause !== 'cold')
    expect(starved).toEqual([])
  })
})
