import { useState } from 'react'
import { CAST, type LogEntry, type Relationships, type VillagerId } from '../engine/index.ts'
import { VILLAGER_LOOKS } from '../render/palette.ts'
import { buildWeb, pairStory, type WebEdge } from '../sim/relationships.ts'

interface Props {
  relationships: Relationships
  log: LogEntry[]
}

const TIER_LABEL = {
  rivals: 'rivals',
  tense: 'tense',
  neutral: 'neutral',
  friends: 'friends',
  close: 'close friends',
} as const

const name = (id: VillagerId) => CAST[id].name
const sign = (n: number) => (n > 0 ? `+${n}` : String(n))

/** Six villagers on a circle; the line between two shows how they feel about each other. */
export function RelationshipWeb({ relationships, log }: Props) {
  // Not memoized: the inputs are mutated in place by the simulation, and building 15 edges is
  // trivial. The parent re-renders on every tick, which keeps this up to date.
  const web = buildWeb(relationships)
  const [picked, setPicked] = useState<string | null>(null)
  const edge = web.edges.find((e) => `${e.a}+${e.b}` === picked) ?? null
  const story = edge ? pairStory(log, edge.a, edge.b) : null

  const at = (id: VillagerId) => web.nodes.find((n) => n.id === id)!
  const label = (e: WebEdge) =>
    `${name(e.a)} and ${name(e.b)}: ${TIER_LABEL[e.tier]} (${sign(e.now)})`

  return (
    <section className="web" aria-labelledby="web-title">
      <h2 id="web-title">Who feels what</h2>
      <svg viewBox="0 0 100 100" role="group" aria-label="Relationship web">
        {web.edges.map((e) => {
          const from = at(e.a)
          const to = at(e.b)
          const key = `${e.a}+${e.b}`
          return (
            <g
              key={key}
              className={`edge tier-${e.tier}`}
              data-picked={picked === key}
              role="button"
              tabIndex={0}
              aria-label={label(e)}
              onClick={() => setPicked(picked === key ? null : key)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault()
                  setPicked(picked === key ? null : key)
                }
              }}
            >
              <line className="hit" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
              <line
                className="bond"
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                strokeWidth={0.3 + e.strength * 2.7}
              />
              <title>{label(e)}</title>
            </g>
          )
        })}
        {web.nodes.map((n) => (
          <g key={n.id} className="node">
            <circle cx={n.x} cy={n.y} r={5} fill={VILLAGER_LOOKS[n.id].body} />
            <circle cx={n.x} cy={n.y} r={5} fill="none" stroke={VILLAGER_LOOKS[n.id].accent} />
            <text x={n.x} y={n.y + 9.5} textAnchor="middle">
              {name(n.id)}
            </text>
          </g>
        ))}
      </svg>

      {edge && story ? (
        <div className="pair" aria-live="polite">
          <h3>
            {name(edge.a)} and {name(edge.b)}
          </h3>
          <p>
            {TIER_LABEL[edge.tier]} ({sign(edge.now)})
          </p>
          <p className="muted">
            {name(edge.a)} feels {sign(edge.ab)} about {name(edge.b)}; {name(edge.b)} feels{' '}
            {sign(edge.ba)} about {name(edge.a)}.
          </p>
          <p className="muted">
            {story.trades} {story.trades === 1 ? 'trade' : 'trades'} · {story.recentChats} recent{' '}
            {story.recentChats === 1 ? 'chat' : 'chats'} · {story.recentShows} recent{' '}
            {story.recentShows === 1 ? 'show' : 'shows'}
          </p>
        </div>
      ) : (
        <p className="muted">Pick a line to see how two villagers feel about each other.</p>
      )}
    </section>
  )
}
