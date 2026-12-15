import { useEffect, useRef } from 'react'
import { CAST, VILLAGER_IDS } from '../engine/index.ts'
import { VILLAGER_LOOKS } from '../render/palette.ts'

/** A short welcome for first-time visitors: who lives here and how to watch. */
export function Intro({ onClose }: { onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeButton.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="backdrop">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="intro-title">
        <h2 id="intro-title">Welcome to Isla Nube</h2>
        <p>
          Six villagers wake up on a floating island with no memories and no rules. They decide for
          themselves what to do. You are watching a recording of what they did.
        </p>
        <ul>
          {VILLAGER_IDS.map((id) => (
            <li key={id}>
              <span className="dot" style={{ background: VILLAGER_LOOKS[id].body }} aria-hidden />{' '}
              <strong>{CAST[id].name}</strong> the {CAST[id].species}, {CAST[id].role}
            </li>
          ))}
        </ul>
        <h3>How to watch</h3>
        <ul>
          <li>Drag the timeline to move through the days.</li>
          <li>Click a villager to read their needs, thoughts and secret goal.</li>
          <li>Use Camera to follow one of them around.</li>
          <li>Open Times for the island's newspaper and Web for who likes whom.</li>
        </ul>
        <button type="button" className="primary" ref={closeButton} onClick={onClose}>
          Start watching
        </button>
      </div>
    </div>
  )
}
