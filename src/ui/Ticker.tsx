import { clockAt } from '../engine/index.ts'
import type { Snapshot } from '../sim/controller.ts'

/** The most recent notable happenings, newest first. */
export function Ticker({ snapshot }: { snapshot: Snapshot }) {
  return (
    <section className="ticker" aria-labelledby="ticker-title">
      <h2 id="ticker-title">Recent happenings</h2>
      {snapshot.happenings.length === 0 ? (
        <p className="muted">Six villagers just woke up. Nothing has happened yet.</p>
      ) : (
        <ol aria-live="polite">
          {snapshot.happenings.map((h) => {
            const c = clockAt(h.tick)
            return (
              <li key={h.id}>
                <span className="when">
                  Day {c.day}, {String(c.hour).padStart(2, '0')}:00
                </span>
                {h.text}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
