import { useEffect, useState } from 'react'
import { Coprocessor, DEFAULT_COPROCESSOR } from '../brains/coprocessor.ts'
import { OllamaClient } from '../brains/ollama-client.ts'
import { CAST, clockAt } from '../engine/index.ts'
import type { SimulationController, Speed } from '../sim/controller.ts'
import { dayLines } from '../sim/inspector.ts'

/** How many of the latest model calls the log shows. */
const LOG_LINES = 8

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

export function Minds({ controller, speed }: { controller: SimulationController; speed: Speed }) {
  const [co, setCo] = useState<Coprocessor | null>(null)
  // The speed to go back to when Local AI is switched off.
  const [rulesSpeed, setRulesSpeed] = useState<Speed>(1)
  const [checking, setChecking] = useState(false)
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
        {co && failed && (
          <button type="button" onClick={() => void co.start()} disabled={checking}>
            Check again
          </button>
        )}
      </div>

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
              <summary>Call log (latest {Math.min(LOG_LINES, co.calls.length)})</summary>
              <ol>
                {co.calls
                  .slice(-LOG_LINES)
                  .toReversed()
                  .map((call, i) => {
                    const c = clockAt(call.tick)
                    const outcome = call.applied
                      ? 'used'
                      : call.applied === false
                        ? 'refused'
                        : call.ok
                          ? 'waiting'
                          : 'failed'
                    return (
                      <li key={`${call.tick}-${call.kind}-${call.villager}-${i}`}>
                        <span className="when">
                          Day {c.day}, {String(c.hour).padStart(2, '0')}:00 ·{' '}
                          {(call.ms / 1000).toFixed(1)} s
                        </span>
                        {CAST[call.villager].name} · {call.kind} · {outcome}
                        {outcome !== 'used' && call.note !== 'answered' && ` (${call.note})`}
                      </li>
                    )
                  })}
              </ol>
            </details>
          )}
        </>
      ) : (
        <p className="muted">All six villagers think with simple rules. Free and instant.</p>
      )}
    </section>
  )
}
