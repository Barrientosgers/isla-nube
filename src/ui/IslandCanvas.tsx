import { useEffect, useRef, type MouseEvent } from 'react'
import { fitMap, lerpPoint, positionOf, toMap, villagerAt, type Point } from '../render/layout.ts'
import { VILLAGER_IDS, type VillagerId } from '../engine/index.ts'
import { render } from '../render/renderer.ts'
import type { SimulationController } from '../sim/controller.ts'

interface Props {
  controller: SimulationController
}

/**
 * The live island. Every animation frame it advances the simulation by the
 * real time that passed, then redraws. Sized to its container and sharp on
 * high-density screens (devicePixelRatio).
 */
export function IslandCanvas({ controller }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    let size = { width: 0, height: 0 }

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      size = { width: rect.width, height: rect.height }
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    let frame = 0
    let last = performance.now()
    const loop = (now: number) => {
      controller.advance(now - last)
      last = now
      render(ctx, fitMap(size.width, size.height), {
        world: controller.world,
        previous: controller.previous,
        previousVisitor: controller.previousVisitor,
        progress: controller.progress,
        thoughtOf: (id) => controller.visibleThought(id),
        selected: controller.getSnapshot().selected,
        timeMs: controller.elapsedMs,
        reducedMotion: motionQuery.matches,
      })
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [controller])

  /** Click a villager to open their inspector; click empty ground to close it. */
  const pick = (event: MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const vp = fitMap(rect.width, rect.height)
    const click = toMap({ x: event.clientX - rect.left, y: event.clientY - rect.top }, vp)
    const positions = {} as Record<VillagerId, Point>
    for (const id of VILLAGER_IDS)
      positions[id] = lerpPoint(
        controller.previous[id],
        positionOf(controller.world, id),
        controller.progress,
      )
    controller.select(villagerAt(positions, click))
  }

  return (
    <canvas
      ref={canvasRef}
      onClick={pick}
      className="island-canvas"
      role="img"
      aria-label="The floating island of Isla Nube, with six villagers going about their day"
    />
  )
}
