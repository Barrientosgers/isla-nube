/**
 * The eight places, the Village buildings, and the lights that glow at night.
 * Drawings reflect the world: fewer trees as the forest is chopped, berries
 * that come and go with the seasons, houses that rise as work progresses.
 */

import {
  BUILD_COSTS,
  PLACES,
  PLACE_IDS,
  isEventActive,
  type ResourceKind,
  type Season,
  type WorldState,
} from '../engine/index.ts'
import { at, circle, ellipse, label, noise, px, type Frame } from './draw-utils.ts'
import { placePoint, structurePoint, type Point } from './layout.ts'
import { SEASON_COLORS, mix } from './palette.ts'

/** 0..1: how full a place's stock of a resource is. */
function fullness(world: WorldState, place: keyof typeof PLACES, r: ResourceKind): number {
  const source = PLACES[place].sources.find((s) => s.resource === r)
  if (!source) return 0
  return Math.min(1, (world.places[place].stock[r] ?? 0) / source.max)
}

function tree(f: Frame, p: Point, size: number, foliage: string, snow: boolean): void {
  const { ctx } = f
  ctx.fillStyle = '#6b4a2f'
  ctx.fillRect(
    p.x - px(f, 0.35 * size),
    p.y - px(f, 0.6 * size),
    px(f, 0.7 * size),
    px(f, 1.6 * size),
  )
  circle(ctx, p.x, p.y - px(f, 1.6 * size), px(f, 1.5 * size), foliage)
  circle(ctx, p.x - px(f, 0.8 * size), p.y - px(f, 1.0 * size), px(f, 1.1 * size), foliage)
  circle(ctx, p.x + px(f, 0.8 * size), p.y - px(f, 1.0 * size), px(f, 1.1 * size), foliage)
  if (snow)
    ellipse(ctx, p.x, p.y - px(f, 2.6 * size), px(f, 1.0 * size), px(f, 0.5 * size), '#ffffff')
}

function forest(f: Frame, world: WorldState, season: Season): void {
  const c = placePoint('forest')
  const colors = SEASON_COLORS[season]
  const count = 4 + Math.round(fullness(world, 'forest', 'wood') * 10)
  // Back to front so nearer trees overlap farther ones.
  const trees = Array.from({ length: count }, (_, i) => ({
    x: c.x + (noise(i + 10) - 0.5) * 16,
    y: c.y + (noise(i + 20) - 0.5) * 11,
    s: 0.8 + noise(i + 30) * 0.5,
  })).sort((a, b) => a.y - b.y)
  for (const t of trees) {
    const shade = mix(colors.foliage, '#1d3b26', noise(t.x) * 0.35)
    tree(f, at(f, t), t.s, shade, colors.snow)
  }
}

function berryFields(f: Frame, world: WorldState, season: Season): void {
  const { ctx } = f
  const c = placePoint('berry-fields')
  const colors = SEASON_COLORS[season]
  const berries = Math.round(fullness(world, 'berry-fields', 'food') * 5)
  for (let i = 0; i < 9; i++) {
    const p = at(f, {
      x: c.x + ((i % 3) - 1) * 5 + noise(i) * 1.5,
      y: c.y + (Math.floor(i / 3) - 1) * 3.6,
    })
    ellipse(ctx, p.x, p.y, px(f, 2), px(f, 1.4), mix(colors.foliage, '#24502c', 0.3))
    for (let b = 0; b < berries; b++) {
      circle(
        ctx,
        p.x + px(f, (noise(i * 7 + b) - 0.5) * 3),
        p.y + px(f, (noise(i * 5 + b + 50) - 0.5) * 2),
        px(f, 0.38),
        '#c2304f',
      )
    }
  }
}

function quarry(f: Frame, world: WorldState): void {
  const { ctx } = f
  const c = at(f, placePoint('quarry'))
  const face: [number, number][] = [
    [-8, 3],
    [-7, -2],
    [-4, -5],
    [-1, -3.5],
    [2, -6.5],
    [5, -4],
    [8, -1.5],
    [8, 3],
  ]
  ctx.beginPath()
  face.forEach(([dx, dy], i) => {
    const x = c.x + px(f, dx)
    const y = c.y + px(f, dy)
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.closePath()
  ctx.fillStyle = '#8e939c'
  ctx.fill()
  // Strata lines in the rock.
  ctx.strokeStyle = 'rgba(60, 64, 72, 0.35)'
  ctx.lineWidth = Math.max(1, px(f, 0.3))
  for (const dy of [-2.5, 0, 1.8]) {
    ctx.beginPath()
    ctx.moveTo(c.x - px(f, 6.5), c.y + px(f, dy))
    ctx.lineTo(c.x + px(f, 7.5), c.y + px(f, dy - 0.8))
    ctx.stroke()
  }
  const blocks = 2 + Math.round(fullness(world, 'quarry', 'stone') * 4)
  for (let i = 0; i < blocks; i++) {
    ctx.fillStyle = mix('#b7bcc4', '#6f747d', noise(i + 60))
    ctx.fillRect(
      c.x + px(f, -6 + (i % 3) * 4.2),
      c.y + px(f, 3.2 + Math.floor(i / 3) * 1.8),
      px(f, 3.2),
      px(f, 1.6),
    )
  }
}

function shipwreck(f: Frame, world: WorldState): void {
  const { ctx } = f
  const c = at(f, placePoint('shipwreck'))
  ellipse(ctx, c.x, c.y + px(f, 2.5), px(f, 8), px(f, 3), '#e8d6a8') // sand
  ctx.save()
  ctx.translate(c.x, c.y)
  ctx.rotate(-0.25)
  ctx.beginPath()
  ctx.moveTo(-px(f, 5), -px(f, 1))
  ctx.lineTo(px(f, 5), -px(f, 1))
  ctx.lineTo(px(f, 3.5), px(f, 2))
  ctx.lineTo(-px(f, 3.5), px(f, 2))
  ctx.closePath()
  ctx.fillStyle = '#6a4630'
  ctx.fill()
  ctx.fillStyle = '#4a2f20'
  ctx.fillRect(-px(f, 0.3), -px(f, 6), px(f, 0.6), px(f, 5)) // broken mast
  ctx.restore()
  const shells = Math.round(fullness(world, 'shipwreck', 'shells') * 7)
  for (let i = 0; i < shells; i++) {
    circle(
      ctx,
      c.x + px(f, (noise(i + 80) - 0.5) * 13),
      c.y + px(f, 3 + noise(i + 90) * 1.5),
      px(f, 0.45),
      '#f6efe2',
    )
  }
}

function workshop(f: Frame): void {
  const { ctx } = f
  const c = at(f, placePoint('workshop'))
  ctx.fillStyle = '#9a6b43'
  ctx.fillRect(c.x - px(f, 3), c.y - px(f, 2), px(f, 6), px(f, 4))
  ctx.beginPath()
  ctx.moveTo(c.x - px(f, 3.8), c.y - px(f, 2))
  ctx.lineTo(c.x + px(f, 3.8), c.y - px(f, 2))
  ctx.lineTo(c.x + px(f, 2.5), c.y - px(f, 4.2))
  ctx.lineTo(c.x - px(f, 2.5), c.y - px(f, 4.2))
  ctx.closePath()
  ctx.fillStyle = '#5c3d26'
  ctx.fill()
  // A big gear on the wall.
  const spin = f.reducedMotion ? 0 : f.timeMs / 900
  ctx.save()
  ctx.translate(c.x + px(f, 3.6), c.y + px(f, 0.5))
  ctx.rotate(spin)
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = '#c9b27a'
    ctx.fillRect(-px(f, 0.25), -px(f, 1.4), px(f, 0.5), px(f, 0.6))
  }
  circle(ctx, 0, 0, px(f, 1), '#c9b27a')
  circle(ctx, 0, 0, px(f, 0.35), '#5c3d26')
  ctx.restore()
}

function mountain(f: Frame, season: Season): void {
  const { ctx } = f
  const c = at(f, placePoint('pico-nube'))
  const base = c.y + px(f, 8)
  ctx.beginPath()
  ctx.moveTo(c.x - px(f, 14), base)
  ctx.lineTo(c.x - px(f, 2), c.y - px(f, 9))
  ctx.lineTo(c.x + px(f, 1.5), c.y - px(f, 7))
  ctx.lineTo(c.x + px(f, 14), base)
  ctx.closePath()
  ctx.fillStyle = mix('#7d7f95', SEASON_COLORS[season].cliff, 0.3)
  ctx.fill()
  // Snow cap (bigger in winter).
  const cap = season === 'winter' ? 0.6 : 0.35
  ctx.beginPath()
  ctx.moveTo(c.x - px(f, 2), c.y - px(f, 9))
  ctx.lineTo(c.x - px(f, 2 + 12 * cap), c.y - px(f, 9 - 17 * cap))
  ctx.lineTo(c.x + px(f, 1.5 + 12 * cap), c.y - px(f, 9 - 17 * cap))
  ctx.lineTo(c.x + px(f, 1.5), c.y - px(f, 7))
  ctx.closePath()
  ctx.fillStyle = '#f4f7fb'
  ctx.fill()
}

function village(f: Frame, world: WorldState): void {
  const { ctx } = f
  const c = at(f, placePoint('village'))
  ellipse(ctx, c.x, c.y + px(f, 2), px(f, 15), px(f, 9), 'rgba(196, 160, 110, 0.35)') // trodden ground

  const houses = world.structures.filter((s) => s.kind === 'house')
  houses.forEach((h, i) => {
    const p = at(f, structurePoint('house', i))
    const w = px(f, 6)
    const hgt = px(f, 4)
    const done = Math.min(1, h.progress / BUILD_COSTS.house.hours)
    if (h.complete) {
      ctx.fillStyle = '#c99a63'
      ctx.fillRect(p.x - w / 2, p.y - hgt, w, hgt)
      ctx.beginPath()
      ctx.moveTo(p.x - w / 2 - px(f, 0.8), p.y - hgt)
      ctx.lineTo(p.x, p.y - hgt - px(f, 3.2))
      ctx.lineTo(p.x + w / 2 + px(f, 0.8), p.y - hgt)
      ctx.closePath()
      ctx.fillStyle = '#9b3d2e'
      ctx.fill()
      ctx.fillStyle = '#5a3b22'
      ctx.fillRect(p.x - px(f, 0.8), p.y - px(f, 2.2), px(f, 1.6), px(f, 2.2)) // door
    } else {
      // A frame of posts that fills in as work progresses.
      ctx.strokeStyle = '#8a6440'
      ctx.lineWidth = Math.max(1, px(f, 0.4))
      const posts = Math.max(1, Math.round(done * 6))
      for (let k = 0; k < posts; k++) {
        const x = p.x - w / 2 + (w * k) / 5
        ctx.beginPath()
        ctx.moveTo(x, p.y)
        ctx.lineTo(x, p.y - hgt * Math.min(1, done * 1.5))
        ctx.stroke()
      }
      if (done > 0.6) {
        ctx.beginPath()
        ctx.moveTo(p.x - w / 2, p.y - hgt)
        ctx.lineTo(p.x + w / 2, p.y - hgt)
        ctx.stroke()
      }
    }
  })

  drawSacred(f, world)

  const fire = world.structures.find((s) => s.kind === 'fire')
  if (fire) {
    const p = at(f, structurePoint('fire', 0))
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2
      circle(
        ctx,
        p.x + Math.cos(a) * px(f, 1.8),
        p.y + Math.sin(a) * px(f, 0.9),
        px(f, 0.55),
        '#8d8f96',
      )
    }
    ctx.strokeStyle = '#5c3d26'
    ctx.lineWidth = Math.max(1, px(f, 0.5))
    ctx.beginPath()
    ctx.moveTo(p.x - px(f, 1.2), p.y + px(f, 0.3))
    ctx.lineTo(p.x + px(f, 1.2), p.y - px(f, 0.3))
    ctx.stroke()
  }
}

/** The shrine (a standing stone) and the church (a hall with a tall spire). */
function drawSacred(f: Frame, world: WorldState): void {
  const { ctx } = f
  for (const s of world.structures) {
    if (s.kind !== 'shrine' && s.kind !== 'church') continue
    const p = at(f, structurePoint(s.kind, 0))
    // Half see-through while it is being built, growing with the work.
    const done = s.complete ? 1 : 0.25 + 0.5 * Math.min(1, s.progress / BUILD_COSTS[s.kind].hours)
    ctx.globalAlpha = done
    if (s.kind === 'shrine') {
      ctx.fillStyle = '#a9abb3'
      ctx.fillRect(p.x - px(f, 0.8), p.y - px(f, 3.4), px(f, 1.6), px(f, 3.4))
      circle(ctx, p.x, p.y - px(f, 4.2), px(f, 0.9), '#ffe9a8')
    } else {
      ctx.fillStyle = '#e4dccb'
      ctx.fillRect(p.x - px(f, 4), p.y - px(f, 4.5), px(f, 8), px(f, 4.5))
      ctx.fillRect(p.x - px(f, 1.4), p.y - px(f, 8), px(f, 2.8), px(f, 4))
      ctx.beginPath()
      ctx.moveTo(p.x - px(f, 2), p.y - px(f, 8))
      ctx.lineTo(p.x, p.y - px(f, 12))
      ctx.lineTo(p.x + px(f, 2), p.y - px(f, 8))
      ctx.closePath()
      ctx.fillStyle = '#4b5f8f'
      ctx.fill()
      circle(ctx, p.x, p.y - px(f, 12.4), px(f, 0.7), '#ffe9a8')
      ctx.fillStyle = '#5a3b22'
      ctx.fillRect(p.x - px(f, 1), p.y - px(f, 2.6), px(f, 2), px(f, 2.6))
    }
    ctx.globalAlpha = 1
  }
}

/** Ground-level drawing of every place (before villagers and the night tint). */
export function drawPlaces(f: Frame, world: WorldState, season: Season): void {
  mountain(f, season)
  quarry(f, world)
  forest(f, world, season)
  workshop(f)
  village(f, world)
  berryFields(f, world, season)
  shipwreck(f, world)
}

/** Below this many pixels per map unit (phones), place names are hidden to avoid clutter. */
export const LABELS_MIN_SCALE = 5

/** Place names, drawn small under each place. */
export function drawPlaceLabels(f: Frame): void {
  if (f.vp.scale < LABELS_MIN_SCALE) return
  const size = Math.max(10, px(f, 1.7))
  for (const id of PLACE_IDS) {
    const p = at(f, placePoint(id))
    const below = id === 'pico-nube' ? 9 : id === 'village' ? 12.5 : id === 'workshop' ? -7.5 : 6.5
    label(
      f,
      PLACES[id].name.replace(/^the /, ''),
      p.x,
      p.y + px(f, below),
      size,
      'rgba(255,255,255,0.85)',
    )
  }
}

/** Things that glow: drawn after the night tint so they shine in the dark. */
export function drawLights(f: Frame, world: WorldState): void {
  const { ctx } = f
  const pulse = f.reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(f.timeMs / 500)
  const glowing = isEventActive(world, 'glowing-stones')

  // The glow at the summit of Pico Nube.
  const peak = at(f, { x: PLACES['pico-nube'].x - 0.3, y: PLACES['pico-nube'].y - 9.5 })
  const r = px(f, glowing ? 3.4 : 2.2) * pulse
  const halo = ctx.createRadialGradient(peak.x, peak.y, 0, peak.x, peak.y, r * 2.5)
  halo.addColorStop(0, 'rgba(160, 240, 255, 0.95)')
  halo.addColorStop(1, 'rgba(160, 240, 255, 0)')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(peak.x, peak.y, r * 2.5, 0, Math.PI * 2)
  ctx.fill()
  if (world.milestones.summitReachedBy.length > 0) {
    ctx.fillStyle = '#ffd54a'
    ctx.fillRect(peak.x + px(f, 1.5), peak.y - px(f, 3), px(f, 2), px(f, 1.2)) // a flag
    ctx.fillStyle = '#5c3d26'
    ctx.fillRect(peak.x + px(f, 1.3), peak.y - px(f, 3), px(f, 0.3), px(f, 3))
  }

  // Glowing stones sparkle in the quarry.
  if (glowing) {
    const q = placePoint('quarry')
    for (let i = 0; i < 6; i++) {
      const p = at(f, { x: q.x + (noise(i + 700) - 0.5) * 10, y: q.y + (noise(i + 710) - 0.5) * 6 })
      ctx.globalAlpha = f.reducedMotion ? 0.8 : 0.5 + 0.5 * Math.sin(f.timeMs / 300 + i)
      circle(ctx, p.x, p.y, px(f, 0.7), '#9ff3ff')
    }
    ctx.globalAlpha = 1
  }

  // Lit windows at night.
  if (f.night > 0.3) {
    world.structures
      .filter((s) => s.kind === 'house')
      .forEach((h, i) => {
        if (!h.complete) return
        const p = at(f, structurePoint('house', i))
        ctx.fillStyle = `rgba(255, 214, 120, ${f.night})`
        ctx.fillRect(p.x + px(f, 1.4), p.y - px(f, 3), px(f, 1.2), px(f, 1))
      })
  }

  // The village fire.
  if (world.fireLit) {
    const p = at(f, structurePoint('fire', 0))
    const flicker = f.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(f.timeMs / 90)
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, px(f, 9))
    glow.addColorStop(0, 'rgba(255, 170, 70, 0.45)')
    glow.addColorStop(1, 'rgba(255, 170, 70, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(p.x, p.y, px(f, 9), 0, Math.PI * 2)
    ctx.fill()
    ellipse(ctx, p.x, p.y - px(f, 1.2) * flicker, px(f, 1), px(f, 1.8) * flicker, '#ff9a2e')
    ellipse(ctx, p.x, p.y - px(f, 0.9) * flicker, px(f, 0.55), px(f, 1.1) * flicker, '#ffe08a')
  }
}
