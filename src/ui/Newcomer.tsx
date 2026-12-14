import { useState, type FormEvent } from 'react'
import {
  CAST,
  MAX_VISITOR_NAME,
  PLACES,
  PLACE_IDS,
  RESOURCE_KINDS,
  VISITOR_LOOKS,
  MAX_VISITOR_SAID,
  visitorTalk,
  VILLAGER_IDS,
  doubtOf,
  clockAt,
  type PlaceId,
  type ResourceKind,
  type VillagerId,
  type VisitorLook,
} from '../engine/index.ts'
import type { SimulationController } from '../sim/controller.ts'
import { gloss, glossary } from '../sim/words.ts'
import { actionLabel, lastResult, whoIsHere, workHere } from '../sim/newcomer.ts'
import { useSimulation } from './useSimulation.ts'

function Arrive({ controller }: { controller: SimulationController }) {
  const [name, setName] = useState('')
  const [look, setLook] = useState<VisitorLook>('otter')
  const [problem, setProblem] = useState('')

  const join = (event: FormEvent) => {
    event.preventDefault()
    const result = controller.arrive(name, look)
    setProblem(result.ok ? '' : result.reason)
  }

  return (
    <form onSubmit={join}>
      <label>
        Name
        <input
          value={name}
          maxLength={MAX_VISITOR_NAME}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        Look
        <select value={look} onChange={(e) => setLook(e.target.value as VisitorLook)}>
          {VISITOR_LOOKS.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={name.trim() === ''}>
        Wash ashore
      </button>
      {problem && <p className="muted">{problem}</p>}
    </form>
  )
}

/** A trade with one side chosen as nothing is a gift. */
function Trade({ controller, here }: { controller: SimulationController; here: VillagerId[] }) {
  const [chosen, setChosen] = useState<VillagerId>('mei')
  const [give, setGive] = useState<ResourceKind | ''>('food')
  const [giveAmount, setGiveAmount] = useState(1)
  const [get, setGet] = useState<ResourceKind | ''>('')
  const [getAmount, setGetAmount] = useState(1)
  const other = here.includes(chosen) ? chosen : here[0]
  if (!other) return <p className="muted">Nobody is here to trade with.</p>

  const offer = () =>
    controller.choose({
      type: 'trade',
      with: other,
      give: give ? { [give]: giveAmount } : {},
      get: get ? { [get]: getAmount } : {},
    })

  const side = (
    label: string,
    kind: ResourceKind | '',
    setKind: (kind: ResourceKind | '') => void,
    amount: number,
    setAmount: (amount: number) => void,
  ) => (
    <div className="side-of-trade">
      <label>
        {label}
        <select value={kind} onChange={(e) => setKind(e.target.value as ResourceKind | '')}>
          <option value="">nothing</option>
          {RESOURCE_KINDS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>
      <input
        type="number"
        aria-label={`${label}: how much`}
        min={1}
        max={99}
        value={amount}
        disabled={kind === ''}
        onChange={(e) => setAmount(Math.max(1, Math.floor(Number(e.target.value)) || 1))}
      />
    </div>
  )

  return (
    <>
      <label>
        Trade with
        <select value={other} onChange={(e) => setChosen(e.target.value as VillagerId)}>
          {here.map((id) => (
            <option key={id} value={id}>
              {CAST[id].name}
            </option>
          ))}
        </select>
      </label>
      {side('You give', give, setGive, giveAmount, setGiveAmount)}
      {side('You get', get, setGet, getAmount, setGetAmount)}
      <button type="button" disabled={!give && !get} onClick={offer}>
        {get ? 'Offer the trade' : 'Give it'}
      </button>
    </>
  )
}

/** How many of the latest lines are listed. */
const LINES = 6

function Talk({ controller, here }: { controller: SimulationController; here: VillagerId[] }) {
  const { replying } = useSimulation(controller)
  const [chosen, setChosen] = useState<VillagerId>('coco')
  const [text, setText] = useState('')
  const to = here.includes(chosen) ? chosen : here[0]
  const lines = visitorTalk(controller.world).slice(-LINES)
  const name = controller.world.visitor?.name ?? 'You'
  // A newcomer does not speak the language: they read what the Translator can.
  const { language, translator } = controller.world
  const known = language.on ? glossary(translator) : null

  const say = (words: string) => {
    if (!to || !words.trim()) return
    setText('')
    void controller.say(to, words)
  }

  return (
    <>
      {to && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            say(text)
          }}
        >
          <label>
            Talk to
            <select value={to} onChange={(e) => setChosen(e.target.value as VillagerId)}>
              {here.map((id) => (
                <option key={id} value={id}>
                  {CAST[id].name}
                </option>
              ))}
            </select>
          </label>
          <input
            aria-label="What you say"
            placeholder="What you say"
            value={text}
            maxLength={MAX_VISITOR_SAID}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="picker">
            <button type="submit" disabled={replying !== null || text.trim() === ''}>
              Say it
            </button>
            <button
              type="button"
              disabled={replying !== null}
              onClick={() => say('What do you think of the Creator?')}
            >
              Ask about the Creator
            </button>
          </div>
        </form>
      )}
      {replying && <p className="muted">{CAST[replying].name} is thinking…</p>}
      {lines.length > 0 && (
        <ol className="whispers">
          {lines.map((line, i) => (
            <li key={`${line.tick}-${i}`}>
              <span className="when">
                Day {clockAt(line.tick).day} ·{' '}
                {line.mine ? `${name} to ${CAST[line.with].name}` : CAST[line.with].name}
              </span>
              {known && line.island ? (
                <>
                  “{line.island}” <span className="muted">({gloss(line.island, known)})</span>
                </>
              ) : (
                <>“{line.text}”</>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  )
}

const DOUBTS = { none: '', wondering: 'wondering', suspects: 'suspects you' }

function Suspicion({ controller }: { controller: SimulationController }) {
  const { world } = controller
  const noticed = VILLAGER_IDS.filter((id) => (world.visitor?.suspicion[id] ?? 0) > 0)
  if (noticed.length === 0) return null
  return (
    <>
      <h4>Suspicion</h4>
      <ul className="faith doubts">
        {noticed.map((id) => {
          const level = world.visitor?.suspicion[id] ?? 0
          return (
            <li key={id}>
              <span>{CAST[id].name}</span>
              <meter min={0} max={100} value={level} aria-label={`${CAST[id].name}'s suspicion`} />
              <span className="muted">
                {Math.round(level)} {DOUBTS[doubtOf(world, id)]}
              </span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** Two presses, because it cannot be undone. */
function Reveal({ controller }: { controller: SimulationController }) {
  const [sure, setSure] = useState(false)
  if (controller.world.revelation) return <p className="muted">They know who you are.</p>
  if (!sure)
    return (
      <button type="button" onClick={() => setSure(true)}>
        Reveal yourself…
      </button>
    )
  return (
    <div className="picker" role="group" aria-label="Reveal yourself">
      <p>Tell the whole island you are the Creator? This cannot be undone.</p>
      <button type="button" onClick={() => controller.reveal()}>
        Yes, reveal
      </button>
      <button type="button" onClick={() => setSure(false)}>
        Stay hidden
      </button>
    </div>
  )
}

/** Living undercover: the owner's own newcomer, and what they do next. */
export function Newcomer({ controller }: { controller: SimulationController }) {
  const { choice, holding } = useSimulation(controller)
  const [to, setTo] = useState<PlaceId>('village')
  const { world } = controller
  const v = world.visitor

  if (!v)
    return (
      <>
        <h3>Join undercover</h3>
        <Arrive controller={controller} />
      </>
    )

  const here = whoIsHere(world)
  const result = lastResult(world.log)
  const where = v.travel ? `walking to ${PLACES[v.travel.to].name}` : PLACES[v.location].name
  const busy = v.travel !== null || v.collapsedHours > 0

  return (
    <>
      <h3>You, as {v.name}</h3>
      <p>
        {where}
        {v.collapsedHours > 0 && ' · collapsed'}
        <br />
        Food {Math.round(v.needs.food)} · Warmth {Math.round(v.needs.warmth)} · Energy{' '}
        {Math.round(v.needs.energy)}
        <br />
        Carrying: {RESOURCE_KINDS.map((r) => `${v.inventory[r]} ${r}`).join(', ')}
      </p>
      <p className="muted">
        {here.length ? `Here: ${here.map((id) => CAST[id].name).join(', ')}` : 'Nobody else here.'}
      </p>
      {result && <p role="status">{result}</p>}
      <Suspicion controller={controller} />
      <p className="muted">Next hour: {choice ? actionLabel(choice) : 'you look after yourself'}</p>

      {!busy && (
        <>
          <label>
            Walk to
            <select value={to} onChange={(e) => setTo(e.target.value as PlaceId)}>
              {PLACE_IDS.map((id) => (
                <option key={id} value={id}>
                  {PLACES[id].name}
                </option>
              ))}
            </select>
          </label>
          <div className="picker" role="group" aria-label="What to do">
            <button
              type="button"
              disabled={to === v.location}
              onClick={() => controller.choose({ type: 'move', to })}
            >
              Walk
            </button>
            {workHere(world).map((verb) => (
              <button key={verb} type="button" onClick={() => controller.choose({ type: verb })}>
                {verb}
              </button>
            ))}
            <button type="button" onClick={() => controller.choose({ type: 'eat' })}>
              eat
            </button>
            <button type="button" onClick={() => controller.choose({ type: 'sleep' })}>
              sleep
            </button>
          </div>
          <Talk controller={controller} here={here} />
          <Trade controller={controller} here={here} />
        </>
      )}

      <label>
        <input
          type="checkbox"
          checked={holding}
          onChange={(e) => controller.setHolding(e.target.checked)}
        />
        Wait for me to choose
      </label>
      <Reveal controller={controller} />
      <button type="button" onClick={() => controller.leave()}>
        Sail away
      </button>
    </>
  )
}
