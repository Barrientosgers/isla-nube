import { useEffect, useState } from 'react'
import {
  Coprocessor,
  DEFAULT_COPROCESSOR,
  MAX_CAP,
  type CallRecord,
  type JobKind,
} from '../brains/coprocessor.ts'
import { OllamaClient } from '../brains/ollama-client.ts'
import { CAST, VILLAGER_IDS, clockAt, type VillagerId } from '../engine/index.ts'
import type { SimulationController, Speed } from '../sim/controller.ts'
import { dayLines } from '../sim/inspector.ts'

/**
 * The "Villager minds" switch: Rules (default) or Local AI.
 *
 * Local AI sends prompts to the Ollama server on this computer for all six
 * villagers, and runs the island at half speed so the model can keep up. This component is only shown in
 * the local dev build, so the public site can never reach Ollama.
 */
/**
 * One model call takes about 2.3 s (measured). Six villagers need at least 12 calls an
 * island day (plans and diaries); a day holds about 10 at 1x and about 20 at half speed.
 */
const AI_SPEED: Speed = 0.5

const KINDS: Record<JobKind, string> = {
  whisper: 'Whispers',
  plan: 'Plans',
  talk: 'Talk',
  reflect: 'Diaries',
  angel: 'Angel',
  reply: 'Replies to you',
}

function CallLine({ call }: { call: CallRecord }) {
  const c = clockAt(call.tick)
  const outcome = call.applied
    ? 'used'
    : call.applied === false
      ? 'refused'
      : call.ok
        ? 'waiting'
        : call.attempts === 0
          ? 'not sent'
          : 'failed'
  return (
    <li>
      <span className="when">
        Day {c.day}, {String(c.hour).padStart(2, '0')}:00
        {call.attempts > 0 && ` · ${(call.ms / 1000).toFixed(1)} s`}
      </span>
      {call.villager === 'angel' ? 'The angel' : CAST[call.villager].name} · {call.kind} · {outcome}
      {outcome !== 'used' && call.note !== 'answered' && ` (${call.note})`}
      {call.answer && <code>{call.answer}</code>}
    </li>
  )
}

export function Minds({ controller, speed }: { controller: SimulationController; speed: Speed }) {
  const [co, setCo] = useState<Coprocessor | null>(null)
  // The speed to go back to when Local AI is switched off.
  const [rulesSpeed, setRulesSpeed] = useState<Speed>(1)
  const [checking, setChecking] = useState(false)
  // The owner's daily limit, remembered while the page is open.
  const [cap, setCap] = useState(DEFAULT_COPROCESSOR.capPerDay)
  const [onlyWho, setOnlyWho] = useState<VillagerId | ''>('')
  const [onlyKind, setOnlyKind] = useState<JobKind | ''>('')
  // The coprocessor changes between island hours (a call finishes, a retry
  // happens), so re-read its status once a second while it is on.
  const [, refresh] = useState(0)
  useEffect(() => {
    if (!co) return
    const timer = setInterval(() => refresh((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [co])

  const turnOn = async () => {
    setChecking(true)
    const next = new Coprocessor(new OllamaClient((url, init) => window.fetch(url, init)), {
      summarizeDay: dayLines,
      capPerDay: cap,
    })
    setCo(next)
    setRulesSpeed(speed)
    controller.setSpeed(AI_SPEED)
    controller.attachMinds(next)
    await next.start()
    setChecking(false)
  }

  const turnOff = () => {
    co?.stop()
    controller.attachMinds(null)
    controller.setSpeed(rulesSpeed)
    setCo(null)
  }

  const changeCap = (value: number) => {
    setCap(value)
    co?.setCap(value)
  }

  const togglePause = () => {
    if (!co) return
    co.setPaused(!co.status().paused)
    refresh((n) => n + 1)
  }

  const calls = (co?.calls ?? [])
    .filter((c) => (!onlyWho || c.villager === onlyWho) && (!onlyKind || c.kind === onlyKind))
    .toReversed()

  const status = co?.status() ?? null
  const failed = status?.state === 'down' || status?.state === 'no-model'
  const thinkers = DEFAULT_COPROCESSOR.villagers.map((id) => CAST[id].name).join(', ')

  return (
    <section className="minds" aria-labelledby="minds-title">
      <h2 id="minds-title">Villager minds</h2>
      <div className="picker" role="group" aria-label="How villagers think">
        <button type="button" aria-pressed={!co} onClick={turnOff}>
          Rules
        </button>
        <button type="button" aria-pressed={!!co} disabled={!!co} onClick={() => void turnOn()}>
          Local AI
        </button>
        {co && status?.state === 'ready' && (
          <button type="button" aria-pressed={status.paused} onClick={togglePause}>
            {status.paused ? 'Resume AI' : 'Pause AI'}
          </button>
        )}
        {co && failed && (
          <button type="button" onClick={() => void co.start()} disabled={checking}>
            Check again
          </button>
        )}
      </div>

      <label className="cap">
        Daily AI limit
        <input
          type="number"
          min={0}
          max={MAX_CAP}
          value={cap}
          onChange={(e) => changeCap(Math.min(MAX_CAP, Math.max(0, Math.round(+e.target.value))))}
        />
        calls per island day
      </label>

      {status ? (
        <>
          <p className={`minds-status ${status.state}`} role="status">
            {status.message}
          </p>
          {status.state === 'ready' && speed > AI_SPEED && (
            <p className="minds-hint" role="note">
              At {speed}× the model cannot keep up, so plans arrive too late to use. Local AI works
              best at {AI_SPEED}×.
            </p>
          )}
          <p className="muted">
            Thinking with the model: {thinkers}. Calls today {status.callsToday} of {status.cap}
            {status.queued > 0 && ` · ${status.queued} waiting`}
            {status.busy && ' · thinking…'}
          </p>
          {co && co.calls.length > 0 && (
            <details className="calllog">
              <summary>Call log ({co.calls.length})</summary>
              <div className="filters">
                <select
                  aria-label="Show calls by villager"
                  value={onlyWho}
                  onChange={(e) => setOnlyWho(e.target.value as VillagerId | '')}
                >
                  <option value="">Everyone</option>
                  {VILLAGER_IDS.map((id) => (
                    <option key={id} value={id}>
                      {CAST[id].name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Show calls by kind"
                  value={onlyKind}
                  onChange={(e) => setOnlyKind(e.target.value as JobKind | '')}
                >
                  <option value="">All kinds</option>
                  {Object.entries(KINDS).map(([kind, label]) => (
                    <option key={kind} value={kind}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              {calls.length === 0 ? (
                <p className="muted">No calls match.</p>
              ) : (
                <ol>
                  {calls.map((call, i) => (
                    <CallLine key={`${call.tick}-${call.kind}-${call.villager}-${i}`} call={call} />
                  ))}
                </ol>
              )}
            </details>
          )}
        </>
      ) : (
        <p className="muted">All six villagers think with simple rules. Free and instant.</p>
      )}
    </section>
  )
}
