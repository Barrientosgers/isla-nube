import { EVENTS, ISLAND_NAME, clockAt, formatClock } from '../engine/index.ts'
import type { Snapshot } from '../sim/controller.ts'

const SEASON_ICON = { spring: '🌱', summer: '☀️', autumn: '🍂', winter: '❄️' } as const

export function StatusBar({ snapshot }: { snapshot: Snapshot }) {
  const clock = clockAt(snapshot.tick)
  const weather =
    snapshot.events.length > 0 ? snapshot.events.map((e) => EVENTS[e].name).join(', ') : 'Clear'
  return (
    <header className="status-bar">
      <h1 className="title">{ISLAND_NAME}</h1>
      <p className="clock" aria-live="off">
        <span aria-hidden="true">{SEASON_ICON[clock.season]} </span>
        {formatClock(clock)}
        <span className="muted"> · {clock.isNight ? 'Night' : 'Day'}</span>
      </p>
      <p className="weather">
        Weather: <strong>{weather}</strong>
      </p>
    </header>
  )
}
