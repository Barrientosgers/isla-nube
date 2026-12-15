import { useEffect, useState, type ReactNode } from 'react'
import type { Replay } from '../replay/format.ts'
import { loadGallery, loadReplay, type GalleryEntry } from '../replay/gallery.ts'
import { ReplayScreen } from './ReplayScreen.tsx'

const fetchFile = (url: string) => window.fetch(url)

/** Extra controls the local build adds. The public site passes none. */
export type ViewerTools = (
  open: (replay: Replay) => void,
  problem: (message: string) => void,
) => ReactNode

/**
 * The public site: it only plays published replays. Nothing here runs an
 * island, saves one or calls a model, so the public build does not contain the
 * code that does (vite.config.ts fails the build if it ever does).
 */
export function ViewerApp({ tools }: { tools?: ViewerTools }) {
  // undefined: still loading. null: the list could not be read.
  const [gallery, setGallery] = useState<GalleryEntry[] | null | undefined>(undefined)
  const [replay, setReplay] = useState<Replay | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [opening, setOpening] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void loadGallery(fetchFile, import.meta.env.BASE_URL).then((list) => {
      if (!cancelled) setGallery(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const open = (next: Replay) => {
    setNotice(null)
    setReplay(next)
  }

  const choose = async (entry: GalleryEntry) => {
    setOpening(entry.file)
    const result = await loadReplay(fetchFile, import.meta.env.BASE_URL, entry)
    setOpening(null)
    if (result.ok) open(result.replay)
    else setNotice(`That replay could not be opened: ${result.reason}.`)
  }

  if (replay) return <ReplayScreen replay={replay} onClose={() => setReplay(null)} />

  return (
    <main className="viewer">
      <h1>Isla Nube</h1>
      <p>
        Six villagers wake up on a floating island with no memories, no rules and no shared
        language. Watch what they make of it.
      </p>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {gallery === undefined && <p className="muted">Looking for replays…</p>}
      {gallery === null && <p>The list of replays could not be loaded. Try reloading the page.</p>}
      {gallery?.length === 0 && <p className="muted">No replays are published yet.</p>}
      <ul>
        {gallery?.map((entry) => (
          <li key={entry.file}>
            <button type="button" disabled={opening !== null} onClick={() => void choose(entry)}>
              {opening === entry.file ? 'Opening…' : entry.title}
            </button>
            <span>{entry.description}</span>
          </li>
        ))}
      </ul>
      {tools?.(open, setNotice)}
    </main>
  )
}
