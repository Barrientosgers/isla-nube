/**
 * The renderer: draws one frame of the island from the world. It only reads
 * the world; it never changes it.
 *
 * Layers, back to front:
 *   sky and stars -> clouds -> island -> river -> places -> labels -> villagers
 *   -> night tint -> weather -> lights (fire, windows, summit) -> bubbles
 */

import { VILLAGER_IDS, clockAt, type VillagerId, type WorldState } from '../engine/index.ts'
import { drawBubbles } from './bubbles.ts'
import type { Ctx, Frame } from './draw-utils.ts'
import { drawCloudSea, drawIsland, drawRiver, drawSky } from './island.ts'
import {
  lerpPoint,
  positionOf,
  visitorPosition,
  toScreen,
  type Point,
  type Viewport,
} from './layout.ts'
import { daylight } from './palette.ts'
import { drawLights, drawPlaceLabels, drawPlaces } from './places.ts'
import { drawNewcomer, drawVillagers } from './villagers.ts'
import { drawNight, drawWeather } from './weather.ts'

export interface RenderInput {
  world: WorldState
  /** Positions before the last step, for smooth movement. */
  previous: Record<VillagerId, Point>
  previousVisitor: Point | null
  /** 0..1 progress into the next hour. */
  progress: number
  thoughtOf: (id: VillagerId) => string | null
  /** The villager to ring, if the inspector is open. */
  selected: VillagerId | null
  timeMs: number
  reducedMotion: boolean
}

export function render(ctx: Ctx, vp: Viewport, input: RenderInput): void {
  const { world, progress } = input
  const clock = clockAt(world.tick)
  const night = 1 - daylight(clock.season, clock.hour, progress)
  const f: Frame = { ctx, vp, timeMs: input.timeMs, night, reducedMotion: input.reducedMotion }

  ctx.clearRect(0, 0, vp.width, vp.height)
  drawSky(f, clock.season, clock.hour, progress)
  drawCloudSea(f)
  drawIsland(f, clock.season)
  drawRiver(f, clock.season, clock.season === 'winter')
  drawPlaces(f, world, clock.season)
  drawPlaceLabels(f)

  const positions = {} as Record<VillagerId, Point>
  for (const id of VILLAGER_IDS) {
    positions[id] = lerpPoint(input.previous[id], positionOf(world, id), progress)
  }
  const asleep = (id: VillagerId) =>
    world.villagers[id].collapsedHours > 0 ||
    (clock.isNight && world.villagers[id].travel === null && sleptLastHour(world, id))
  const drawn = drawVillagers(f, world, positions, asleep)
  const newcomer = visitorPosition(world)
  if (newcomer) {
    const from = input.previousVisitor ?? newcomer
    drawNewcomer(f, world, lerpPoint(from, newcomer, progress), sleptAsVisitor(world))
  }
  if (input.selected) drawSelection(ctx, vp, positions[input.selected], input.timeMs)

  drawNight(f)
  drawWeather(f, world, clock.season)
  drawLights(f, world)
  drawBubbles(f, drawn, input.thoughtOf)
}

/** Whether the villager's most recent action was sleeping (from the log). */
function sleptLastHour(world: WorldState, id: VillagerId): boolean {
  const lastTick = world.tick - 1
  for (let i = world.log.length - 1; i >= 0; i--) {
    const e = world.log[i]
    if (e.tick < lastTick) return false
    if (e.type === 'action' && e.villager === id) return e.action.type === 'sleep'
  }
  return false
}

function sleptAsVisitor(world: WorldState): boolean {
  const lastTick = world.tick - 1
  for (let i = world.log.length - 1; i >= 0; i--) {
    const e = world.log[i]
    if (e.tick < lastTick) return false
    if (e.type === 'visitor-action') return e.action.type === 'sleep'
  }
  return false
}

/** A pulsing ring under the picked villager. */
function drawSelection(ctx: Ctx, vp: Viewport, at: Point, timeMs: number): void {
  const center = toScreen(at, vp)
  const pulse = 1 + 0.08 * Math.sin(timeMs / 250)
  ctx.save()
  ctx.strokeStyle = '#ffb454'
  ctx.lineWidth = Math.max(1.5, vp.scale * 0.35)
  ctx.beginPath()
  ctx.arc(center.x, center.y, vp.scale * 3.4 * pulse, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}
