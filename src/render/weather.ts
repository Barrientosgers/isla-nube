/** Night tint, storms, droughts and snowfall, drawn over the land. */

import { isEventActive, type Season, type WorldState } from '../engine/index.ts'
import { noise, type Frame } from './draw-utils.ts'

/** Darken the land as night falls (lights are drawn after this). */
export function drawNight(f: Frame): void {
  if (f.night <= 0) return
  const { ctx, vp } = f
  ctx.fillStyle = `rgba(8, 14, 40, ${f.night * 0.55})`
  ctx.fillRect(0, 0, vp.width, vp.height)
}

export function drawWeather(f: Frame, world: WorldState, season: Season): void {
  const { ctx, vp } = f
  const t = f.reducedMotion ? 0 : f.timeMs

  if (isEventActive(world, 'drought')) {
    ctx.fillStyle = 'rgba(255, 196, 92, 0.12)'
    ctx.fillRect(0, 0, vp.width, vp.height)
  }

  if (isEventActive(world, 'storm')) {
    ctx.fillStyle = 'rgba(30, 38, 60, 0.28)'
    ctx.fillRect(0, 0, vp.width, vp.height)
    ctx.strokeStyle = 'rgba(200, 215, 240, 0.45)'
    ctx.lineWidth = 1
    ctx.beginPath()
    const drops = f.reducedMotion ? 60 : 140
    for (let i = 0; i < drops; i++) {
      const x = (noise(i) * vp.width + t * 0.15) % vp.width
      const y = (noise(i + 1000) * vp.height + t * 0.9) % vp.height
      ctx.moveTo(x, y)
      ctx.lineTo(x - 3, y + 12)
    }
    ctx.stroke()
  } else if (season === 'winter') {
    // Gentle snowfall.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
    for (let i = 0; i < 70; i++) {
      const x = (noise(i + 2000) * vp.width + Math.sin(t / 900 + i) * 12) % vp.width
      const y = (noise(i + 3000) * vp.height + t * 0.04) % vp.height
      ctx.beginPath()
      ctx.arc(x, y, 1.6, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}
