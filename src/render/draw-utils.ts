/** Small drawing helpers shared by the renderer modules. */

import type { Point, Viewport } from './layout.ts'
import { toScreen } from './layout.ts'

export type Ctx = CanvasRenderingContext2D

/** Everything a draw function needs besides the world. */
export interface Frame {
  ctx: Ctx
  vp: Viewport
  /** Real time in ms, for animations (flames, rain, twinkling). */
  timeMs: number
  /** 0 (full day) to 1 (full night). */
  night: number
  reducedMotion: boolean
}

/** Map units to pixels. */
export const px = (f: Frame, units: number) => units * f.vp.scale

/** A map point to a screen point. */
export const at = (f: Frame, p: Point) => toScreen(p, f.vp)

/** A stable pseudo-random number in [0, 1) for decoration (not the simulation). */
export function noise(i: number): number {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453
  return s - Math.floor(s)
}

export function circle(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath()
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
}

export function ellipse(
  ctx: Ctx,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill: string,
  rotation = 0,
): void {
  ctx.beginPath()
  ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rotation, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
}

/** A closed smooth shape through points (midpoint quadratic curves). */
export function smoothShape(ctx: Ctx, points: Point[]): void {
  const n = points.length
  ctx.beginPath()
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const start = mid(points[n - 1], points[0])
  ctx.moveTo(start.x, start.y)
  for (let i = 0; i < n; i++) {
    const p = points[i]
    const m = mid(p, points[(i + 1) % n])
    ctx.quadraticCurveTo(p.x, p.y, m.x, m.y)
  }
  ctx.closePath()
}

export function label(
  f: Frame,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  const { ctx } = f
  ctx.font = `600 ${size}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.lineWidth = Math.max(2, size / 4)
  ctx.strokeStyle = 'rgba(15, 20, 32, 0.55)'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}
