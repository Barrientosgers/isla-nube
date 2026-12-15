import { describe, expect, it } from 'vitest'
import { cameraView, FOLLOW_ZOOM, moveCamera, WHOLE_ISLAND } from './camera.ts'
import { fitMap, toScreen } from './layout.ts'

describe('camera', () => {
  const whole = fitMap(800, 600)

  it('shows the whole island exactly as before when it follows nobody', () => {
    expect(cameraView(whole, WHOLE_ISLAND)).toEqual(whole)
  })

  it('puts the followed point in the middle of the screen', () => {
    const at = { x: 20, y: 70 }
    const view = cameraView(whole, moveCamera(WHOLE_ISLAND, at, 0, true))
    expect(toScreen(at, view)).toEqual({ x: 400, y: 300 })
    expect(view.scale).toBeCloseTo(whole.scale * FOLLOW_ZOOM)
  })

  it('glides there and back', () => {
    const at = { x: 20, y: 70 }
    let camera = moveCamera(WHOLE_ISLAND, at, 16)
    expect(camera.x).toBeLessThan(50)
    expect(camera.x).toBeGreaterThan(20)
    for (let i = 0; i < 200; i++) camera = moveCamera(camera, at, 16)
    expect(camera.x).toBeCloseTo(20, 1)
    for (let i = 0; i < 200; i++) camera = moveCamera(camera, null, 16)
    expect(camera.zoom).toBeCloseTo(1, 2)
  })
})
