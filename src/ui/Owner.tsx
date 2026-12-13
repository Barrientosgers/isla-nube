import { useState, type FormEvent } from 'react'
import {
  CAST,
  EVENTS,
  EVENT_KINDS,
  MAX_WHISPER,
  VILLAGER_IDS,
  clockAt,
  isEventActive,
  type VillagerId,
} from '../engine/index.ts'
import type { SimulationController } from '../sim/controller.ts'
import { whisperReports, type WhisperReport } from '../sim/inspector.ts'
import { God } from './God.tsx'
import { Newcomer } from './Newcomer.tsx'

/** How many of the latest whispers are listed. */
const LISTED = 5

function outcome(report: WhisperReport): string {
  if (report.believed === null) return 'thinking it over (answers on the next island hour or so)'
  let text = report.believed ? 'believed it' : 'doubted it'
  if (report.about) text += `, thinks less of ${CAST[report.about].name}`
  return report.told ? `${text}, told ${CAST[report.told].name}` : `${text}, kept it quiet`
}

/**
 * What only the island's owner can do: whisper to a villager and start events.
 * Shown in the local dev build only. It is not merely hidden on the public
 * site; it is not shipped there.
 */
export function Owner({ controller }: { controller: SimulationController }) {
  const [to, setTo] = useState<VillagerId>('tavi')
  const [text, setText] = useState('')
  const { world } = controller
  const reports = whisperReports(world.log).slice(0, LISTED)

  const send = (event: FormEvent) => {
    event.preventDefault()
    if (controller.whisper(to, text).ok) setText('')
  }

  return (
    <details className="owner">
      <summary>Creator tools (only you)</summary>

      <form onSubmit={send}>
        <label>
          Whisper to
          <select value={to} onChange={(e) => setTo(e.target.value as VillagerId)}>
            {VILLAGER_IDS.map((id) => (
              <option key={id} value={id}>
                {CAST[id].name}
              </option>
            ))}
          </select>
        </label>
        <textarea
          aria-label="Whisper"
          placeholder="Something only they will hear"
          maxLength={MAX_WHISPER}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" disabled={text.trim() === ''}>
          Send whisper
        </button>
      </form>

      {reports.length > 0 && (
        <ol className="whispers">
          {reports.map((report, i) => (
            <li key={`${report.tick}-${report.to}-${i}`}>
              <span className="when">
                Day {clockAt(report.tick).day} ·{' '}
                {report.from ? `${CAST[report.from].name} to` : 'You to'} {CAST[report.to].name}
              </span>
              “{report.text}” <span className="muted">{outcome(report)}</span>
            </li>
          ))}
        </ol>
      )}

      <h3>Start an event</h3>
      <div className="picker" role="group" aria-label="Start an event">
        {EVENT_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            title={EVENTS[kind].description}
            disabled={isEventActive(world, kind)}
            onClick={() => controller.startEvent(kind)}
          >
            {EVENTS[kind].name}
          </button>
        ))}
      </div>

      <God controller={controller} />

      <Newcomer controller={controller} />
    </details>
  )
}
