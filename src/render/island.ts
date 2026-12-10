/**
 * The backdrop: sky, stars, the sea of clouds, and the floating island itself
 * (grassy top, rocky underside, and the river that falls off its edge).
 */

import type { Season } from '../engine/index.ts'
import { at, circle, ellipse, noise, px, smoothShape, type Frame } from './draw-utils.ts'
import type { Point } from './layout.ts'
import { SEASON_COLORS, horizonColor, mix, skyColor } from './palette.ts'

/** The island's outline in map units (clockwise from the top). */
const OUTLINE: Point[] = [
  { x: 50, y: 4 },
  { x: 66, y: 10 },
  { x: 82, y: 20 },
  { x: 93, y: 36 },
  { x: 92, y: 55 },
  { x: 86, y: 74 },
  { x: 74, y: 86 },
  { x: 56, y: 92 },
  { x: 34, y: 93 },
  { x: 14, y: 90 },
  { x: 6, y: 74 },
  { x: 8, y: 52 },
  { x: 14, y: 32 },
  { x: 30, y: 14 },
]

/** The rocky underside, in map units: from the left edge, down to a tip, up to the right. */
const UNDERSIDE: Point[] = [
  { x: 7, y: 60 },
  { x: 10, y: 82 },
  { x: 17, y: 95 },
  { x: 26, y: 99 },
  { x: 33, y: 104 },
  { x: 41, y: 102 },
  { x: 47, y: 109 },
  { x: 54, y: 103 },
  { x: 62, y: 101 },
  { x: 70, y: 96 },
  { x: 80, y: 89 },
  { x: 88, y: 78 },
  { x: 93, y: 58 },
  { x: 50, y: 50 },
]

/** The river's course from the mountain, past Crystal River, off the edge. */
export const RIVER: Point[] = [
  { x: 46, y: 22 },
  { x: 40, y: 38 },
  { x: 42, y: 52 },
  { x: 36, y: 66 },
  { x: 30, y: 78 },
  { x: 26, y: 91 },
]

export function drawSky(f: Frame, season: Season, hour: number, fraction: number): void {
  const { ctx, vp } = f
  const gradient = ctx.createLinearGradient(0, 0, 0, vp.height)
  gradient.addColorStop(0, skyColor(season, hour, fraction))
  gradient.addColorStop(1, horizonColor(season, hour, fraction))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, vp.width, vp.height)

  // Stars appear as night falls.
  if (f.night > 0.05) {
    for (let i = 0; i < 90; i++) {
      const twinkle = f.reducedMotion ? 1 : 0.6 + 0.4 * Math.sin(f.timeMs / 700 + i)
      ctx.globalAlpha = f.night * twinkle * (0.4 + 0.6 * noise(i + 500))
      circle(
        ctx,
        noise(i) * vp.width,
        noise(i + 100) * vp.height * 0.7,
        0.6 + noise(i + 200),
        '#ffffff',
      )
    }
    ctx.globalAlpha = 1
  }
}

/** Soft clouds drifting beneath the island. */
export function drawCloudSea(f: Frame): void {
  const { ctx, vp } = f
  const drift = f.reducedMotion ? 0 : f.timeMs / 120
  const color = mix('#ffffff', '#1c2645', f.night * 0.8)
  ctx.globalAlpha = 0.55
  for (let i = 0; i < 14; i++) {
    const w = vp.width * (0.12 + noise(i + 7) * 0.12)
    const x = ((noise(i + 3) * vp.width * 1.4 + drift * (0.5 + noise(i))) % (vp.width * 1.4)) - w
    const y = vp.height * (0.78 + noise(i + 11) * 0.22)
    ellipse(ctx, x, y, w, w * 0.22, color)
  }
  ctx.globalAlpha = 1
}

export function drawIsland(f: Frame, season: Season): void {
  const { ctx } = f
  const colors = SEASON_COLORS[season]
  const rim = OUTLINE.map((p) => at(f, p))

  // Rocky underside: a jagged cone hanging below the island.
  const under = UNDERSIDE.map((p) => at(f, p))
  ctx.beginPath()
  ctx.moveTo(under[0].x, under[0].y)
  for (const p of under.slice(1)) ctx.lineTo(p.x, p.y)
  ctx.closePath()
  const top = Math.min(...under.map((p) => p.y))
  const bottom = Math.max(...under.map((p) => p.y))
  const rock = ctx.createLinearGradient(0, top, 0, bottom)
  rock.addColorStop(0, colors.cliff)
  rock.addColorStop(1, mix(colors.cliff, '#2a2230', 0.65))
  ctx.fillStyle = rock
  ctx.fill()

  // An earth band shows the island's thickness under the grass.
  ctx.save()
  ctx.translate(0, px(f, 3))
  smoothShape(ctx, rim)
  ctx.fillStyle = mix(colors.cliff, '#000000', 0.15)
  ctx.fill()
  ctx.restore()

  // The grassy top, with a darker rim for depth.
  smoothShape(ctx, rim)
  ctx.fillStyle = colors.grassShade
  ctx.fill()
  ctx.save()
  ctx.translate(0, -px(f, 1.2))
  smoothShape(ctx, rim)
  ctx.fillStyle = colors.grass
  ctx.fill()
  ctx.restore()

  // Little tufts of texture.
  for (let i = 0; i < 70; i++) {
    const p = at(f, { x: 15 + noise(i + 300) * 70, y: 18 + noise(i + 400) * 68 })
    ellipse(ctx, p.x, p.y, px(f, 1.2), px(f, 0.5), colors.grassShade)
  }
}

export function drawRiver(f: Frame, season: Season, frozen: boolean): void {
  const { ctx } = f
  const points = RIVER.map((p) => at(f, p))
  const water = frozen ? '#d7ecf7' : season === 'summer' ? '#4fb3e8' : '#5ab8e6'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [width, color] of [
    [px(f, 3.2), mix(water, '#1d4e6e', 0.35)],
    [px(f, 2.2), water],
  ] as const) {
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length - 1; i++) {
      const m = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 }
      ctx.quadraticCurveTo(points[i].x, points[i].y, m.x, m.y)
    }
    const last = points[points.length - 1]
    ctx.lineTo(last.x, last.y)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }

  // The waterfall off the edge of the island.
  if (!frozen) {
    const edge = points[points.length - 1]
    const fall = ctx.createLinearGradient(0, edge.y, 0, edge.y + px(f, 16))
    fall.addColorStop(0, water)
    fall.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = fall
    ctx.fillRect(edge.x - px(f, 1.1), edge.y, px(f, 2.2), px(f, 16))
  }
}
