import { describe, expect, it } from 'vitest'
import { allGoalProgress, goalProgress } from './goals.ts'
import { BUILD_COSTS } from './structures.ts'
import { give, testWorld } from './test-utils.ts'

describe('secret goal progress', () => {
  it('starts near zero for everyone', () => {
    expect(allGoalProgress(testWorld())).toEqual({
      bruno: 0,
      luma: 0,
      tavi: 0,
      mei: 0,
      coco: 0,
      gizmo: 0,
    })
  })

  it('Bruno: building progress, complete when a house he worked on is done', () => {
    const world = testWorld()
    const house = {
      id: 's1',
      kind: 'house' as const,
      place: 'village' as const,
      progress: BUILD_COSTS.house.hours / 2,
      complete: false,
      builders: ['bruno' as const],
      residents: [],
      lastWorkTick: -1,
      workersThisHour: 0,
    }
    world.structures.push(house)
    expect(goalProgress(world, 'bruno')).toBe(50)
    house.complete = true
    expect(goalProgress(world, 'bruno')).toBe(100)
  })

  it('Luma: climbing counts, the summit completes it', () => {
    const world = testWorld()
    world.villagers.luma.stats.climbHours = 10
    expect(goalProgress(world, 'luma')).toBe(30)
    world.milestones.summitReachedBy.push('luma')
    expect(goalProgress(world, 'luma')).toBe(100)
  })

  it('Tavi: complete only while holding the most shells', () => {
    const world = testWorld()
    give(world, 'tavi', { shells: 5 })
    give(world, 'mei', { shells: 10 })
    expect(goalProgress(world, 'tavi')).toBe(50)
    give(world, 'tavi', { shells: 6 })
    expect(goalProgress(world, 'tavi')).toBe(100)
  })

  it('Mei: days in a row with no one hungry', () => {
    const world = testWorld()
    world.milestones.noHungerStreak = 7
    expect(goalProgress(world, 'mei')).toBe(50)
  })

  it('Coco: audience size, complete after a festival', () => {
    const world = testWorld()
    world.villagers.coco.stats.bestAudience = 2
    expect(goalProgress(world, 'coco')).toBe(40)
    world.milestones.festivals.push({ tick: 10, by: 'coco', audience: 5 })
    expect(goalProgress(world, 'coco')).toBe(100)
  })

  it('Gizmo: breakthroughs, complete with an invention of their own', () => {
    const world = testWorld()
    world.milestones.inventionProgress = 2
    expect(goalProgress(world, 'gizmo')).toBe(40)
    world.milestones.inventions.push({ id: 'fishing-net', by: 'mei', tick: 1 })
    expect(goalProgress(world, 'gizmo')).toBe(40)
    world.milestones.inventions.push({ id: 'wheelbarrow', by: 'gizmo', tick: 2 })
    expect(goalProgress(world, 'gizmo')).toBe(100)
  })
})
