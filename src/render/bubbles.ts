/**
 * Speech bubbles with each villager's current thought. Bubbles that would
 * overlap are nudged upward so they stay readable.
 */

import type { VillagerId } from '../engine/index.ts'
import { px, type Frame } from './draw-utils.ts'
import type { VillagerDraw } from './villagers.ts'
import { BODY } from './villagers.ts'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Split text into lines that fit `maxWidth`. */
function wrap(f: Frame, text: string, maxWidth: number): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (f.ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

interface Placed {
  box: Box
  lines: string[]
  speaker: { x: number; y: number }
}

/**
 * Find a free spot for a bubble: centered above the speaker first, then
 * shifted left or right, then one row higher, and so on.
 */
function findSpot(f: Frame, base: Box, taken: Box[]): Box {
  const shifts = [0, -0.6, 0.6, -1.2, 1.2]
  for (let row = 0; row < 4; row++) {
    for (const s of shifts) {
      const box = { ...base, x: base.x + s * base.w, y: base.y - row * (base.h + 4) }
      box.x = Math.min(Math.max(4, box.x), f.vp.width - box.w - 4)
      if (!taken.some((b) => overlaps(b, box))) return box
    }
  }
  return base
}

export function drawBubbles(
  f: Frame,
  villagers: VillagerDraw[],
  thoughtOf: (id: VillagerId) => string | null,
): void {
  const { ctx } = f
  const size = Math.max(11, px(f, 1.5))
  ctx.font = `500 ${size}px system-ui, sans-serif`
  const pad = size * 0.5
  const head = px(f, BODY) * 1.3

  // 1. Lay out every bubble.
  const placed: Placed[] = []
  for (const v of villagers) {
    const text = thoughtOf(v.id)
    if (!text) continue
    // With the camera close up, someone off screen says nothing rather than at the edge.
    const { x, y } = v.screen
    if (x < 0 || y < 0 || x > f.vp.width || y > f.vp.height) continue
    const lines = wrap(f, text, size * 11)
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + pad * 2
    const h = lines.length * size * 1.25 + pad * 1.4
    const base: Box = { x: v.screen.x - w / 2, y: v.screen.y - px(f, BODY) * 2.2 - h, w, h }
    placed.push({
      box: findSpot(
        f,
        base,
        placed.map((p) => p.box),
      ),
      lines,
      speaker: v.screen,
    })
  }

  // 2. Tails first, so bubble bodies sit on top of any tail that crosses them.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
  for (const { box, speaker } of placed) {
    const tailX = Math.min(Math.max(box.x + size, speaker.x), box.x + box.w - size)
    ctx.beginPath()
    ctx.moveTo(tailX - size * 0.35, box.y + box.h - 1)
    ctx.lineTo(speaker.x, speaker.y - head)
    ctx.lineTo(tailX + size * 0.35, box.y + box.h - 1)
    ctx.closePath()
    ctx.fill()
  }

  // 3. Bodies and text.
  for (const { box, lines } of placed) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
    ctx.strokeStyle = 'rgba(20, 28, 48, 0.25)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(box.x, box.y, box.w, box.h, size * 0.6)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#1c2333'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    lines.forEach((line, i) => ctx.fillText(line, box.x + pad, box.y + pad * 0.7 + i * size * 1.25))
  }
}
