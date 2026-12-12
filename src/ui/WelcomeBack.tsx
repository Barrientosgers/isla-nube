import { useEffect, useRef } from 'react'
import { CAST, HOURS_PER_DAY } from '../engine/index.ts'
import type { CatchUpResult } from '../sim/catch-up.ts'
import type { Bond } from '../sim/recap.ts'

interface Props {
  away: CatchUpResult
  onClose: () => void
}

/** "3 days and 4 hours" */
function duration(hours: number): string {
  const days = Math.floor(hours / HOURS_PER_DAY)
  const rest = hours % HOURS_PER_DAY
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
  if (days === 0) return part(rest, 'hour')
  return rest === 0 ? part(days, 'day') : `${part(days, 'day')} and ${part(rest, 'hour')}`
}

const pair = (bond: Bond) => `${CAST[bond.a].name} and ${CAST[bond.b].name}`

/** The "While you were away" dialog. */
export function WelcomeBack({ away, onClose }: Props) {
  const { recap } = away
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeButton.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const progressed = recap.goals.filter((g) => Math.round(g.after) > Math.round(g.before))
  const { housesBuilt, festivals, collapses, trades } = recap.counts

  return (
    <div className="backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="away-title">
        <h2 id="away-title">While you were away</h2>
        <p className="muted">
          {duration(recap.hours)} passed on the island (days {recap.fromDay} to {recap.toDay}).
          {away.capped && ' You were gone a long time, so we only caught up on the first year.'}
        </p>

        {recap.topMoments.length === 0 ? (
          <p>A quiet stretch: nothing big happened.</p>
        ) : (
          <section>
            <h3>Biggest moments</h3>
            <ul>
              {recap.topMoments.map((m) => (
                <li key={`${m.tick}-${m.text}`}>
                  <span className="when">Day {m.day}</span>
                  {m.text}
                </li>
              ))}
            </ul>
          </section>
        )}

        {(recap.friendships.length > 0 || recap.grudges.length > 0) && (
          <section>
            <h3>Friends and rivals</h3>
            <ul>
              {recap.friendships.map((b) => (
                <li key={pair(b)}>{pair(b)} grew closer.</li>
              ))}
              {recap.grudges.map((b) => (
                <li key={pair(b)}>{pair(b)} grew apart.</li>
              ))}
            </ul>
          </section>
        )}

        {progressed.length > 0 && (
          <section>
            <h3>Secret goals</h3>
            <ul>
              {progressed.map((g) => (
                <li key={g.id}>
                  {CAST[g.id].name}: {Math.round(g.before)}% → {Math.round(g.after)}%
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="muted">
          {housesBuilt} {housesBuilt === 1 ? 'house' : 'houses'} built · {festivals}{' '}
          {festivals === 1 ? 'festival' : 'festivals'} · {trades}{' '}
          {trades === 1 ? 'trade' : 'trades'} · {collapses}{' '}
          {collapses === 1 ? 'collapse' : 'collapses'}
        </p>

        <button type="button" className="primary" ref={closeButton} onClick={onClose}>
          Back to the island
        </button>
      </div>
    </div>
  )
}
