import { clockAt, type LogEntry, type Translator } from '../engine/index.ts'
import { VILLAGER_LOOKS } from '../render/palette.ts'
import { buildFeed, FEED_SIZE } from '../sim/conversations.ts'

/** Who is spending time with whom, newest first. */
export function Conversations({ log, island }: { log: LogEntry[]; island: Translator | null }) {
  const feed = buildFeed(log, FEED_SIZE, island)

  return (
    <section className="feed" aria-labelledby="feed-title">
      <h2 id="feed-title">Conversations</h2>
      {feed.length === 0 ? (
        <p className="muted">Nobody has talked yet.</p>
      ) : (
        <ol>
          {feed.map((item) => {
            const c = clockAt(item.tick)
            return (
              <li key={item.id} className={item.kind === 'said' ? 'said' : undefined}>
                <span className="dots" aria-hidden>
                  {item.people.slice(0, 4).map((id) => (
                    <span
                      key={id}
                      className="dot"
                      style={{ background: VILLAGER_LOOKS[id].body }}
                    />
                  ))}
                </span>
                <span>
                  <span className="when">
                    Day {c.day}, {String(c.hour).padStart(2, '0')}:00
                  </span>
                  {item.text}
                </span>
              </li>
            )
          })}
        </ol>
      )}
      <p className="muted">
        {island
          ? 'Quoted lines are in the island’s language. In brackets is what the Translator has worked out, with “?” for words it cannot read yet.'
          : 'Villagers using simple rules have no words, so their chats are summaries. Quoted lines come from villagers thinking with the local AI model.'}
      </p>
    </section>
  )
}
