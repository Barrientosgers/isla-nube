import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Replay } from '../replay/format.ts'
import { loadGallery, loadReplay, type GalleryEntry } from '../replay/gallery.ts'
import { Intro } from './Intro.tsx'
import { ReplayScreen } from './ReplayScreen.tsx'

const fetchFile = (url: string) => window.fetch(url)

/** Extra controls the local build adds. The public site passes none. */
export type ViewerTools = (
  open: (replay: Replay) => void,
  problem: (message: string) => void,
) => ReactNode

/** Remembered in this browser, so the introduction is shown once. */
const INTRO_SEEN = 'isla-nube-intro-seen'

function introSeen(): boolean {
  try {
    return window.localStorage.getItem(INTRO_SEEN) === 'yes'
  } catch {
    return false
  }
}

function rememberIntro(): void {
  try {
    window.localStorage.setItem(INTRO_SEEN, 'yes')
  } catch {
    // Storage is blocked: the introduction shows again next time, which is fine.
  }
}

/** `?replay=first-week` opens first-week.json, so a replay can be linked to. */
const nameOf = (entry: GalleryEntry) => entry.file.replace(/\.json$/, '')
const wanted = () => new URLSearchParams(window.location.search).get('replay')

function urlFor(name: string | null): URL {
  const url = new URL(window.location.href)
  if (name === null) url.searchParams.delete('replay')
  else url.searchParams.set('replay', name)
  return url
}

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
  const [intro, setIntro] = useState(() => !introSeen())
  // Whether opening the replay added a step to the browser's history.
  const pushed = useRef(false)

  const open = useCallback((next: Replay) => {
    setNotice(null)
    setReplay(next)
  }, [])

  const choose = useCallback(
    async (entry: GalleryEntry) => {
      setOpening(entry.file)
      const result = await loadReplay(fetchFile, import.meta.env.BASE_URL, entry)
      setOpening(null)
      if (result.ok) open(result.replay)
      else setNotice(`That replay could not be opened: ${result.reason}.`)
      return result.ok
    },
    [open],
  )

  /** Open whatever the address bar asks for. */
  const followAddress = useCallback(
    (list: GalleryEntry[]) => {
      const name = wanted()
      if (name === null) return setReplay(null)
      const entry = list.find((e) => nameOf(e) === name)
      if (entry) void choose(entry)
      else setNotice('That replay is not in the gallery.')
    },
    [choose],
  )

  useEffect(() => {
    let cancelled = false
    void loadGallery(fetchFile, import.meta.env.BASE_URL).then((list) => {
      if (cancelled) return
      setGallery(list)
      if (list && wanted() !== null) followAddress(list)
    })
    return () => {
      cancelled = true
    }
  }, [followAddress])

  useEffect(() => {
    const onBack = () => {
      pushed.current = false
      followAddress(gallery ?? [])
    }
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [followAddress, gallery])

  const pick = async (entry: GalleryEntry) => {
    if (!(await choose(entry))) return
    window.history.pushState(null, '', urlFor(nameOf(entry)))
    pushed.current = true
  }

  const close = () => {
    if (pushed.current) return window.history.back()
    window.history.replaceState(null, '', urlFor(null))
    setReplay(null)
  }

  const closeIntro = useCallback(() => {
    rememberIntro()
    setIntro(false)
  }, [])

  // The introduction comes first, so a linked replay does not start behind it.
  if (replay && !intro) return <ReplayScreen replay={replay} onClose={close} />

  return (
    <main className="viewer">
      <h1>Isla Nube</h1>
      <p>
        Six villagers wake up on a floating island with no memories, no rules and no shared
        language. Watch what they make of it.
      </p>
      <p>
        <button type="button" onClick={() => setIntro(true)}>
          Who lives here?
        </button>{' '}
        <a href={`${import.meta.env.BASE_URL}findings.html`}>What we measured</a>
      </p>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {gallery === undefined && <p className="muted">Looking for replays…</p>}
      {gallery === null && <p>The list of replays could not be loaded. Try reloading the page.</p>}
      {gallery?.length === 0 && <p className="muted">No replays are published yet.</p>}
      <ul className="gallery">
        {gallery?.map((entry) => (
          <li key={entry.file}>
            <h2>{entry.title}</h2>
            <p>{entry.description}</p>
            <p className="muted">
              {entry.days} island days ·{' '}
              {entry.minds === 'rules' ? 'simple rules' : `local AI (${entry.minds})`}
            </p>
            <button
              type="button"
              className="primary"
              disabled={opening !== null}
              onClick={() => void pick(entry)}
            >
              {opening === entry.file ? 'Opening…' : 'Watch'}
              <span className="visually-hidden"> {entry.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {tools?.(open, setNotice)}
      {intro && <Intro onClose={closeIntro} />}
    </main>
  )
}
