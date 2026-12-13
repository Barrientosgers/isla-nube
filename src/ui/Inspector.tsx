import { CAST, VILLAGER_IDS, clockAt, type Needs, type VillagerId } from '../engine/index.ts'
import { VILLAGER_LOOKS } from '../render/palette.ts'
import type { SimulationController, Snapshot } from '../sim/controller.ts'
import { inspect } from '../sim/inspector.ts'

interface Props {
  controller: SimulationController
  snapshot: Snapshot
}

const NEED_LABELS: Record<keyof Needs, string> = {
  food: 'Food',
  warmth: 'Warmth',
  happiness: 'Happiness',
  energy: 'Energy',
}

const sign = (n: number) => (n > 0 ? `+${n}` : String(n))

/** Pick a villager (here or by clicking the map) to see how they are doing and why. */
export function Inspector({ controller, snapshot }: Props) {
  const selected = snapshot.selected
  const view = selected
    ? inspect(controller.world, selected, controller.thoughts[selected]?.text ?? null)
    : null

  return (
    <section className="inspector" aria-labelledby="inspector-title">
      <h2 id="inspector-title">Villagers</h2>
      <div className="picker" role="group" aria-label="Choose a villager">
        {VILLAGER_IDS.map((id: VillagerId) => (
          <button
            key={id}
            type="button"
            aria-pressed={selected === id}
            onClick={() => controller.select(selected === id ? null : id)}
          >
            <span className="dot" style={{ background: VILLAGER_LOOKS[id].body }} aria-hidden />
            {CAST[id].name}
          </button>
        ))}
      </div>

      {!view ? (
        <p className="muted">Click a villager on the map, or pick one above.</p>
      ) : (
        <article className="villager" aria-live="polite">
          <h3>
            {view.name} the {view.species}
            <span className="muted"> · {view.role}</span>
          </h3>
          <p className="where">
            {view.where}
            {view.hasHome ? ' · has a home' : ' · no home yet'}
          </p>
          <p className="thought">
            {view.thought ? (
              `“${view.thought}”`
            ) : (
              <span className="muted">Nothing on their mind yet.</span>
            )}
          </p>

          {view.newcomer && <p className="muted">{view.newcomer}</p>}

          {view.plan && (
            <p className="plan">
              <strong>Today:</strong> {view.plan}
            </p>
          )}

          {view.faith !== null && (
            <p className="muted">
              Faith <meter min={0} max={100} value={view.faith} aria-label="Faith" /> {view.faith}
            </p>
          )}

          <h4>Needs</h4>
          <dl className="needs">
            {(Object.keys(NEED_LABELS) as (keyof Needs)[]).map((key) => (
              <div key={key}>
                <dt>{NEED_LABELS[key]}</dt>
                <dd>
                  <meter
                    min={0}
                    max={100}
                    low={25}
                    high={60}
                    optimum={100}
                    value={view.needs[key]}
                  />
                  <span>{view.needs[key]}</span>
                </dd>
              </div>
            ))}
          </dl>

          <h4>Carrying</h4>
          <p>
            {view.inventory.food} food · {view.inventory.wood} wood · {view.inventory.stone} stone ·{' '}
            {view.inventory.shells} shells
          </p>

          <h4>Secret goal</h4>
          <p>{view.goal.description}</p>
          <p className="progress-row">
            <progress max={100} value={view.goal.progress} />
            <span>{view.goal.progress}%</span>
          </p>

          <h4>Personality</h4>
          <p>{view.personality}</p>
          <p className="muted">Quirks: {view.quirks.join('; ')}.</p>

          <h4>Feels about the others</h4>
          <ul className="feelings">
            {view.feelings.map((f) => (
              <li key={f.id} className={`tier-${f.tier}`}>
                {CAST[f.id].name} <span>{sign(f.score)}</span>
              </li>
            ))}
          </ul>

          {view.diary.length > 0 && (
            <>
              <h4>Diary</h4>
              <ol className="diary">
                {view.diary.map((entry) => (
                  <li key={entry.tick}>
                    <span className="when">Night of day {entry.day}</span>
                    {entry.text}
                  </li>
                ))}
              </ol>
            </>
          )}

          <h4>Recently</h4>
          {view.recent.length === 0 ? (
            <p className="muted">Nothing yet.</p>
          ) : (
            <ol className="recent">
              {view.recent.map((line) => {
                const c = clockAt(line.tick)
                return (
                  <li key={`${line.tick}-${line.text}`}>
                    <span className="when">
                      Day {c.day}, {String(c.hour).padStart(2, '0')}:00
                    </span>
                    {line.text}
                    {line.count > 1 && ` (×${line.count})`}
                  </li>
                )
              })}
            </ol>
          )}
          <p className="muted">
            "Recently" is read from the island's log. The diary and plans are written by the local
            AI model, only for the villagers using it.
          </p>
        </article>
      )}
    </section>
  )
}
