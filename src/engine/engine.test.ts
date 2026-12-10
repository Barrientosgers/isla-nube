import { describe, expect, it } from 'vitest'
import { ENGINE_VERSION, ISLAND_NAME } from './index.ts'

describe('engine smoke test', () => {
  it('exposes a version and the island name', () => {
    expect(ENGINE_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
    expect(ISLAND_NAME).toBe('Isla Nube')
  })
})
