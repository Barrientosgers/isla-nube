/**
 * The camera: the whole island, or close up on one villager, moving smoothly
 * between the two. It only changes how the map is scaled and placed; the sky
 * and the weather stay put.
 */

import { lerp, type Point, type Viewport } from './layout.ts'

export interface Camera {
  /** The map point at the middle of the screen. */
  x: number
  y: number
  zoom: number
}

export const WHOLE_ISLAND: Camera = { x: 50, y: 50, zoom: 1 }
/** How close the camera gets when following someone. */
export const FOLLOW_ZOOM = 2.4
/** Time, in ms, to cover about two thirds of the way. */
const EASE_MS = 250

/** The camera `dtMs` later, heading for `target` (null: the whole island). */
export function moveCamera(
  camera: Camera,
  target: Point | null,
  dtMs: number,
  snap = false,
): Camera {
  const goal = target ? { ...target, zoom: FOLLOW_ZOOM } : WHOLE_ISLAND
  const t = snap ? 1 : 1 - Math.exp(-Math.max(0, dtMs) / EASE_MS)
  return {
    x: lerp(camera.x, goal.x, t),
    y: lerp(camera.y, goal.y, t),
    zoom: lerp(camera.zoom, goal.zoom, t),
  }
}

/** `whole` is the viewport that fits the island; this is what the camera sees. */
export function cameraView(whole: Viewport, camera: Camera): Viewport {
  const scale = whole.scale * camera.zoom
  return {
    ...whole,
    scale,
    offsetX: whole.width / 2 - camera.x * scale,
    offsetY: whole.height / 2 - camera.y * scale,
  }
}
