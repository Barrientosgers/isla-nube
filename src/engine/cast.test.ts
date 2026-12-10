import { describe, expect, it } from 'vitest'
import { CAST, VILLAGER_IDS } from './cast.ts'

describe('the cast', () => {
  it('has the six villagers, keyed by their own id', () => {
    expect(VILLAGER_IDS).toEqual(['bruno', 'luma', 'tavi', 'mei', 'coco', 'gizmo'])
    for (const id of VILLAGER_IDS) expect(CAST[id].id).toBe(id)
  })

  it('gives each villager a different secret goal', () => {
    const goals = VILLAGER_IDS.map((id) => CAST[id].secretGoal.kind)
    expect(new Set(goals).size).toBe(6)
  })

  it('keeps every trait between 0 and 1', () => {
    for (const id of VILLAGER_IDS) {
      for (const value of Object.values(CAST[id].traits)) {
        expect(value >= 0 && value <= 1).toBe(true)
      }
    }
  })
})
