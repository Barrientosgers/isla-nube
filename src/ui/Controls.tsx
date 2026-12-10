import { useEffect, useState, type FormEvent } from 'react'
import { SPEEDS, randomSeed, type SimulationController, type Snapshot } from '../sim/controller.ts'

interface Props {
  controller: SimulationController
  snapshot: Snapshot
  onNewIsland: (seed: number) => void
}

/** Keyboard shortcuts, ignored while typing in a text field. */
function useShortcuts(controller: SimulationController) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select, button')) return
      if (e.key === ' ') {
        e.preventDefault()
        controller.togglePause()
      } else if (e.key === 'ArrowRight') {
        controller.stepHour()
      } else if (e.key.toLowerCase() === 'n') {
        controller.nextMorning()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [controller])
}

export function Controls({ controller, snapshot, onNewIsland }: Props) {
  useShortcuts(controller)

  return (
    <nav className="controls" aria-label="Simulation controls">
      <div className="group">
        <button
          type="button"
          className="primary"
          onClick={() => controller.togglePause()}
          aria-label={snapshot.paused ? 'Play' : 'Pause'}
          title="Play or pause (Space)"
        >
          {snapshot.paused ? '▶ Play' : '❚❚ Pause'}
        </button>
        <button type="button" onClick={() => controller.stepHour()} title="Step one hour (→)">
          +1 hour
        </button>
        <button
          type="button"
          onClick={() => controller.nextMorning()}
          title="Skip to next morning (N)"
        >
          Next morning
        </button>
      </div>

      <div className="group" role="group" aria-label="Speed">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            className="speed"
            aria-pressed={snapshot.speed === s}
            onClick={() => controller.setSpeed(s)}
          >
            {s}×
          </button>
        ))}
      </div>

      {/* Keyed by seed: the form resets itself whenever the island changes. */}
      <SeedForm key={snapshot.seed} seed={snapshot.seed} onNewIsland={onNewIsland} />
    </nav>
  )
}

function SeedForm({ seed, onNewIsland }: { seed: number; onNewIsland: (seed: number) => void }) {
  const [text, setText] = useState(String(seed))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = Number(text)
    if (Number.isInteger(value) && value > 0) onNewIsland(value)
  }
  return (
    <form className="group" onSubmit={submit}>
      <label htmlFor="seed">Seed</label>
      <input
        id="seed"
        inputMode="numeric"
        value={text}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
        size={8}
      />
      <button type="submit">Go</button>
      <button type="button" onClick={() => onNewIsland(randomSeed())}>
        New island
      </button>
    </form>
  )
}
