/**
 * The villagers: a round body in each species' colors with distinctive ears
 * and markings, a name tag, a little bounce while walking, "z z z" while
 * asleep, and lying down when collapsed.
 */

import { CAST, VILLAGER_IDS, type VillagerId, type WorldState } from '../engine/index.ts'
import { at, circle, ellipse, label, px, type Frame } from './draw-utils.ts'
import type { Point } from './layout.ts'
import { NEWCOMER_LOOKS, VILLAGER_LOOKS, shade, type VillagerLook } from './palette.ts'

/** Body radius in map units. */
export const BODY = 1.9

function ears(
  f: Frame,
  look: VillagerLook,
  x: number,
  y: number,
  r: number,
  body: string,
  accent: string,
) {
  const { ctx } = f
  switch (look.ears) {
    case 'round':
    case 'small': {
      const s = look.ears === 'small' ? 0.32 : 0.4
      circle(ctx, x - r * 0.7, y - r * 0.75, r * s, body)
      circle(ctx, x + r * 0.7, y - r * 0.75, r * s, body)
      break
    }
    case 'long':
      ellipse(ctx, x - r * 0.4, y - r * 1.3, r * 0.25, r * 0.75, body, -0.15)
      ellipse(ctx, x + r * 0.4, y - r * 1.3, r * 0.25, r * 0.75, body, 0.15)
      ellipse(ctx, x - r * 0.4, y - r * 1.3, r * 0.12, r * 0.55, accent, -0.15)
      ellipse(ctx, x + r * 0.4, y - r * 1.3, r * 0.12, r * 0.55, accent, 0.15)
      break
    case 'pointy':
    case 'tufted': {
      ctx.fillStyle = body
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.moveTo(x + side * r * 0.25, y - r * 0.85)
        ctx.lineTo(x + side * r * 0.85, y - r * (look.ears === 'tufted' ? 1.45 : 1.25))
        ctx.lineTo(x + side * r * 0.9, y - r * 0.45)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    case 'crest':
      for (const [dx, h] of [
        [-0.25, 1.2],
        [0, 1.45],
        [0.25, 1.2],
      ]) {
        ellipse(ctx, x + dx * r, y - r * h, r * 0.16, r * 0.42, accent)
      }
      break
  }
}

function face(
  f: Frame,
  id: VillagerId | null,
  x: number,
  y: number,
  r: number,
  accent: string,
  asleep: boolean,
) {
  const { ctx } = f
  // Markings first, eyes on top.
  if (id === 'bruno') ellipse(ctx, x, y - r * 0.35, r * 0.18, r * 0.65, accent) // badger stripe
  if (id === 'tavi') ellipse(ctx, x, y - r * 0.1, r * 0.75, r * 0.28, accent) // raccoon mask
  if (id === 'luma') {
    circle(ctx, x - r * 0.35, y - r * 0.1, r * 0.33, accent) // owl eye discs
    circle(ctx, x + r * 0.35, y - r * 0.1, r * 0.33, accent)
  }
  const eye = asleep ? '#00000000' : '#1b1b22'
  if (asleep) {
    ctx.strokeStyle = '#1b1b22'
    ctx.lineWidth = Math.max(1, r * 0.1)
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(x + side * r * 0.35, y - r * 0.1, r * 0.14, 0.1, Math.PI - 0.1)
      ctx.stroke()
    }
  } else {
    const eyeColor = id === 'tavi' ? '#f4f4f4' : eye
    circle(ctx, x - r * 0.35, y - r * 0.1, r * 0.12, eyeColor)
    circle(ctx, x + r * 0.35, y - r * 0.1, r * 0.12, eyeColor)
  }
  if (id === 'coco' || id === 'luma') {
    ctx.fillStyle = '#f2a93b' // beak
    ctx.beginPath()
    ctx.moveTo(x - r * 0.15, y + r * 0.15)
    ctx.lineTo(x + r * 0.15, y + r * 0.15)
    ctx.lineTo(x, y + r * 0.45)
    ctx.closePath()
    ctx.fill()
  } else {
    circle(ctx, x, y + r * 0.2, r * 0.12, '#2a2026') // nose
  }
  if (id === 'gizmo') {
    ctx.fillStyle = '#fbf3e0' // big beaver teeth
    ctx.fillRect(x - r * 0.18, y + r * 0.32, r * 0.36, r * 0.3)
  }
}

export interface VillagerDraw {
  id: VillagerId
  /** Screen position of the villager's center. */
  screen: Point
}

/**
 * Draw all villagers at their interpolated positions. Returns where each one
 * was drawn, so bubbles can be placed above them.
 */
export function drawVillagers(
  f: Frame,
  world: WorldState,
  positions: Record<VillagerId, Point>,
  asleep: (id: VillagerId) => boolean,
): VillagerDraw[] {
  const { ctx } = f
  const r = px(f, BODY)
  const drawn: VillagerDraw[] = []
  // Draw back to front.
  const order = [...VILLAGER_IDS].sort((a, b) => positions[a].y - positions[b].y)
  for (const id of order) {
    const v = world.villagers[id]
    const look = VILLAGER_LOOKS[id]
    const body = shade(look.body, f.night * 0.5)
    const accent = shade(look.accent, f.night * 0.5)
    const p = at(f, positions[id])
    const walking = v.travel !== null
    const bob =
      walking && !f.reducedMotion ? Math.abs(Math.sin(f.timeMs / 140 + id.length)) * r * 0.25 : 0
    const x = p.x
    const y = p.y - bob

    ellipse(ctx, p.x, p.y + r * 0.95, r * 0.9, r * 0.28, 'rgba(0,0,0,0.25)') // shadow

    if (v.collapsedHours > 0) {
      ctx.globalAlpha = 0.75
      ellipse(ctx, x, y + r * 0.4, r * 1.2, r * 0.7, body)
      ctx.globalAlpha = 1
      label(f, '…', x, y - r * 1.3, Math.max(10, r * 0.9), '#ffffff')
    } else {
      ears(f, look, x, y, r, body, accent)
      circle(ctx, x, y, r, body)
      face(f, id, x, y, r, accent, asleep(id))
    }
    if (asleep(id) && v.collapsedHours === 0) {
      const drift = f.reducedMotion ? 0 : (f.timeMs / 600) % 1
      label(f, 'z z z', x + r * 1.2, y - r * (1.4 + drift * 0.6), Math.max(9, r * 0.75), '#dfe8ff')
    }
    label(f, CAST[id].name, x, y + r * 1.25, Math.max(8, px(f, 1.45)), '#ffffff')
    drawn.push({ id, screen: { x, y } })
  }
  return drawn
}

/** The newcomer, with a gold name so the owner can find themselves. */
export function drawNewcomer(f: Frame, world: WorldState, position: Point, asleep: boolean): void {
  const v = world.visitor
  if (!v) return
  const { ctx } = f
  const r = px(f, BODY)
  const look = NEWCOMER_LOOKS[v.look]
  const body = shade(look.body, f.night * 0.5)
  const accent = shade(look.accent, f.night * 0.5)
  const p = at(f, position)
  const bob =
    v.travel !== null && !f.reducedMotion ? Math.abs(Math.sin(f.timeMs / 140)) * r * 0.25 : 0
  const y = p.y - bob

  ellipse(ctx, p.x, p.y + r * 0.95, r * 0.9, r * 0.28, 'rgba(0,0,0,0.25)') // shadow
  if (v.collapsedHours > 0) {
    ctx.globalAlpha = 0.75
    ellipse(ctx, p.x, y + r * 0.4, r * 1.2, r * 0.7, body)
    ctx.globalAlpha = 1
  } else {
    ears(f, look, p.x, y, r, body, accent)
    circle(ctx, p.x, y, r, body)
    face(f, null, p.x, y, r, accent, asleep)
  }
  label(f, v.name, p.x, y + r * 1.25, Math.max(8, px(f, 1.45)), '#ffd479')
}
