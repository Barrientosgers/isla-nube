import { useEffect, useState } from 'react'
import { CAST, clockAt, formatClock, VILLAGER_IDS, type VillagerId } from '../engine/index.ts'
import type { Replay } from '../replay/format.ts'
import { ReplayPlayer } from '../replay/player.ts'
import { SPEEDS } from '../sim/view.ts'
import { Dashboards } from './Dashboards.tsx'
import { IslandCanvas } from './IslandCanvas.tsx'
import { StatusBar } from './StatusBar.tsx'
import { useSimulation } from './useSimulation.ts'

/** Watch a recorded island: the same map and dashboards, with a timeline. */
export function ReplayScreen({ replay, onClose }: { replay: Replay; onClose: () => void }) {
  const [player] = useState(() => new ReplayPlayer(replay))
  const snapshot = useSimulation(player)
  const [following, setFollowing] = useState(false)
  const hour = snapshot.tick - replay.start.tick
  const { info } = replay

  /** Follow a villager, or (with '') go back to the whole island. */
  const point = (id: VillagerId | '') => {
    setFollowing(id !== '')
    if (id !== '') player.select(id)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select, button')) return
      if (e.key === ' ') {
        e.preventDefault()
        player.togglePause()
      } else if (e.key === 'ArrowRight') {
        player.seek(player.hour + 1)
      } else if (e.key === 'ArrowLeft') {
        player.seek(player.hour - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [player])

  return (
    <div className="app">
      <StatusBar snapshot={snapshot} />
      <main className="stage">
        <IslandCanvas controller={player} follow={following} />
      </main>
      <nav className="controls" aria-label="Replay controls">
        <label className="timeline">
          <span className="visually-hidden">Timeline</span>
          <input
            type="range"
            min={0}
            max={player.length}
            value={hour}
            onChange={(e) => player.seek(Number(e.target.value))}
            aria-valuetext={formatClock(clockAt(snapshot.tick))}
          />
        </label>
        <div className="group">
          <button type="button" className="primary" onClick={() => player.togglePause()}>
            {snapshot.paused ? '▶ Play' : '❚❚ Pause'}
          </button>
          <button type="button" onClick={() => player.previousMorning()}>
            ⏮ Morning
          </button>
          <button type="button" onClick={() => player.seek(player.hour - 1)}>
            −1 hour
          </button>
          <button type="button" onClick={() => player.seek(player.hour + 1)}>
            +1 hour
          </button>
          <button type="button" onClick={() => player.nextMorning()}>
            Morning ⏭
          </button>
        </div>
        <div className="group" role="group" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              className="speed"
              aria-pressed={snapshot.speed === s}
              onClick={() => player.setSpeed(s)}
            >
              {s}×
            </button>
          ))}
        </div>
        <label className="group">
          Camera
          <select
            value={following ? (snapshot.selected ?? '') : ''}
            onChange={(e) => point(e.target.value as VillagerId | '')}
          >
            <option value="">Whole island</option>
            {VILLAGER_IDS.map((id) => (
              <option key={id} value={id}>
                Follow {CAST[id].name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={onClose}>
          Close replay
        </button>
      </nav>
      <aside className="side">
        <p className="notice" role="status">
          Watching a replay of island {info.seed}.{' '}
          {info.minds === 'rules'
            ? 'The villagers think with simple rules.'
            : `The villagers think with a local AI model (${info.minds}), so their words can be wrong.`}
        </p>
        <Dashboards island={player} snapshot={snapshot} replay />
      </aside>
    </div>
  )
}
