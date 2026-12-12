import type { LogEntry } from '../engine/index.ts'
import { buildHistory } from '../sim/history.ts'

const SEASON_NAMES = { spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'winter' }

/** The History Book: the island's firsts and milestones, newest first. */
export function History({ log }: { log: LogEntry[] }) {
  const entries = buildHistory(log).toReversed()

  return (
    <section className="history" aria-labelledby="history-title">
      <h2 id="history-title">History Book</h2>
      {entries.length === 0 ? (
        <p className="muted">
          Nothing has been written yet. The first pages come with the first big moments.
        </p>
      ) : (
        <ol>
          {entries.map((entry) => (
            <li key={`${entry.tick}-${entry.title}`} className={entry.first ? 'first' : undefined}>
              <span className="when">
                Day {entry.day} · {SEASON_NAMES[entry.season]} {entry.dayOfSeason}, year{' '}
                {entry.year}
              </span>
              <strong>{entry.title}</strong>
              <span>{entry.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
