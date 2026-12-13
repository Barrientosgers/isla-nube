import {
  CAST,
  COMMANDMENTS,
  COMMAND_KINDS,
  MIRACLE_KINDS,
  OBEDIENCE_KINDS,
  PROPHECIES,
  PROPHECY_KINDS,
  VILLAGER_IDS,
  activeCommandment,
  clockAt,
  miracleProblem,
  obeyedCommandment,
  prophecyProblem,
  type MiracleKind,
  type Obedience,
} from '../engine/index.ts'
import { useState } from 'react'
import {
  angelReport,
  reportMailLink,
  reportMood,
  reportSections,
  type AngelReport,
} from '../sim/angel.ts'
import type { SimulationController } from '../sim/controller.ts'

const MIRACLES: Record<MiracleKind, string> = {
  rain: 'Rain',
  harvest: 'Blessed harvest',
  calm: 'Calm the storm',
  lightning: 'Lightning',
}

const OBEDIENCE: Record<Obedience, string> = {
  free: 'Free will: they obey only if they believe',
  faithful: 'Faithful: they obey unless it would harm the village',
  devoted: 'Devoted: they always obey',
}

/** How many of the latest prayers and prophecies are listed. */
const LISTED = 5

/** Where the address for reports is remembered: this browser only, never the code. */
const EMAIL_KEY = 'isla-nube-owner-email'

function Angel({ controller }: { controller: SimulationController }) {
  const [report, setReport] = useState<AngelReport | null>(null)
  const [opening, setOpening] = useState('')
  const [asking, setAsking] = useState(false)
  const [email, setEmail] = useState(() => window.localStorage.getItem(EMAIL_KEY) ?? '')

  const ask = async () => {
    const next = angelReport(controller.world)
    setReport(next)
    setOpening('')
    setAsking(true)
    setOpening((await controller.narrate(reportMood(next))) ?? '')
    setAsking(false)
  }

  const remember = (value: string) => {
    setEmail(value)
    window.localStorage.setItem(EMAIL_KEY, value)
  }

  return (
    <>
      <h3>Your angel</h3>
      <button type="button" disabled={asking} onClick={() => void ask()}>
        {asking ? 'The angel is thinking…' : 'Ask the angel'}
      </button>
      {report && (
        <div className="report">
          {opening && <p className="opening">{opening}</p>}
          {reportSections(report).map((section) => (
            <section key={section.title}>
              <h4>{section.title}</h4>
              <ul>
                {section.lines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </section>
          ))}
          <label>
            Your email
            <input
              type="email"
              value={email}
              placeholder="optional"
              onChange={(e) => remember(e.target.value)}
            />
          </label>
          <a href={reportMailLink(email, report, opening)}>Email it to me</a>
        </div>
      )}
    </>
  )
}

/** The Creator's powers and what the island makes of them. Part of the owner panel. */
export function God({ controller }: { controller: SimulationController }) {
  const { world } = controller
  const { faith } = world
  const order = activeCommandment(world)
  const prayers = faith.prayers.slice(-LISTED).toReversed()
  const prophecies = faith.prophecies.slice(-LISTED).toReversed()

  return (
    <>
      <Angel controller={controller} />

      <h3>Miracles</h3>
      <div className="picker" role="group" aria-label="Miracles">
        {MIRACLE_KINDS.map((kind) => {
          const problem = miracleProblem(world, kind)
          return (
            <button
              key={kind}
              type="button"
              disabled={problem !== null}
              title={problem ?? undefined}
              onClick={() => controller.miracle(kind)}
            >
              {MIRACLES[kind]}
            </button>
          )
        })}
      </div>

      <h3>Prophesy</h3>
      <div className="picker" role="group" aria-label="Prophecies">
        {PROPHECY_KINDS.map((kind) => {
          const problem = prophecyProblem(world, kind)
          return (
            <button
              key={kind}
              type="button"
              disabled={problem !== null}
              title={problem ?? PROPHECIES[kind].words}
              onClick={() => controller.prophesy(kind)}
            >
              {PROPHECIES[kind].words}
            </button>
          )
        })}
      </div>
      {prophecies.length > 0 && (
        <ul className="whispers">
          {prophecies.map((p) => (
            <li key={`${p.tick}-${p.kind}`}>
              <span className="when">Day {clockAt(p.tick).day}</span>
              {PROPHECIES[p.kind].words}{' '}
              <span className="muted">
                {p.state === 'open' ? `waiting until day ${clockAt(p.deadline).day}` : p.state}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3>Command</h3>
      <label>
        Obedience
        <select
          value={faith.obedience}
          onChange={(e) => controller.setObedience(e.target.value as Obedience)}
        >
          {OBEDIENCE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {OBEDIENCE[kind]}
            </option>
          ))}
        </select>
      </label>
      <div className="picker" role="group" aria-label="Commandments">
        {COMMAND_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={order?.kind === kind}
            onClick={() => controller.command(kind)}
          >
            {COMMANDMENTS[kind]}
          </button>
        ))}
      </div>
      {order && (
        <p className="muted">
          “{COMMANDMENTS[order.kind]}” until day {clockAt(order.until).day}. Obeying:{' '}
          {VILLAGER_IDS.filter((id) => obeyedCommandment(world, id))
            .map((id) => CAST[id].name)
            .join(', ') || 'nobody'}
          .
        </p>
      )}

      <h3>Faith</h3>
      <ul className="faith">
        {VILLAGER_IDS.map((id) => (
          <li key={id}>
            <span>{CAST[id].name}</span>
            <meter
              min={0}
              max={100}
              value={faith.levels[id]}
              aria-label={`${CAST[id].name}'s faith`}
            />
            <span className="muted">{Math.round(faith.levels[id])}</span>
          </li>
        ))}
      </ul>

      <h3>Prayers</h3>
      {prayers.length === 0 ? (
        <p className="muted">
          No prayers yet. Villagers pray once you have acted, when they are in need.
        </p>
      ) : (
        <ul className="whispers">
          {prayers.map((p) => (
            <li key={`${p.tick}-${p.from}`}>
              <span className="when">
                Day {clockAt(p.tick).day} · {CAST[p.from].name}
              </span>
              “{p.text}” <span className="muted">{p.state}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
