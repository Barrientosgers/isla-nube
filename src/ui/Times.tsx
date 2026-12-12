import { useState } from 'react'
import type { LogEntry } from '../engine/index.ts'
import { buildEditions, type Edition } from '../sim/newspaper.ts'
import { clockAt } from '../engine/index.ts'

/** Editions shown before "Show older editions". */
const RECENT_EDITIONS = 4

const SEASON_NAMES = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' }

const hour = (tick: number) => `${String(clockAt(tick).hour).padStart(2, '0')}:00`

function EditionView({ edition }: { edition: Edition }) {
  return (
    <article className="edition">
      <header>
        <p className="dateline">
          Day {edition.day} · {SEASON_NAMES[edition.season]} {edition.dayOfSeason}, year{' '}
          {edition.year}
          {!edition.final && ' · today, still going'}
        </p>
        {edition.headline ? (
          <h3>{edition.headline.text}</h3>
        ) : (
          <h3 className="quiet">{edition.quietNote}</h3>
        )}
      </header>
      {edition.stories.length > 0 && (
        <ul>
          {edition.stories.map((story) => (
            <li key={`${story.tick}-${story.text}`}>
              <span className="when">{hour(story.tick)}</span>
              {story.text}
            </li>
          ))}
        </ul>
      )}
      <p className="muted">
        {edition.weather.length > 0 ? `Weather: ${edition.weather.join(', ')}. ` : ''}
        {edition.trades} {edition.trades === 1 ? 'trade' : 'trades'}.
      </p>
    </article>
  )
}

/** The Nube Times: one edition per island day, newest first. */
export function Times({ log, tick }: { log: LogEntry[]; tick: number }) {
  const [showAll, setShowAll] = useState(false)
  const editions = buildEditions(log, tick)
  const shown = showAll ? editions : editions.slice(0, RECENT_EDITIONS)

  return (
    <section className="times" aria-labelledby="times-title">
      <h2 id="times-title">The Nube Times</h2>
      {shown.map((edition) => (
        <EditionView key={edition.day} edition={edition} />
      ))}
      {!showAll && editions.length > RECENT_EDITIONS && (
        <button type="button" onClick={() => setShowAll(true)}>
          Show {editions.length - RECENT_EDITIONS} older editions
        </button>
      )}
    </section>
  )
}
