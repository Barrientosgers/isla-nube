import { useEffect, useRef } from 'react'
import { fitMap } from '../render/layout.ts'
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
        progress: controller.progress,
        thoughtOf: (id) => controller.visibleThought(id),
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

  return (
    <canvas
      ref={canvasRef}
      className="island-canvas"
      role="img"
      aria-label="The floating island of Isla Nube, with six villagers going about their day"
    />
  )
}
