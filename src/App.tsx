import { useCallback, useEffect, useState } from 'react'
import type { CatchUpResult } from './sim/catch-up.ts'
import { SimulationController } from './sim/controller.ts'
import { openIsland } from './sim/session.ts'
import type { Replay } from './replay/format.ts'
import { Controls } from './ui/Controls.tsx'
import { Dashboards } from './ui/Dashboards.tsx'
import { IslandCanvas } from './ui/IslandCanvas.tsx'
import { Minds } from './ui/Minds.tsx'
import { OpenReplay } from './ui/OpenReplay.tsx'
import { Owner } from './ui/Owner.tsx'
import { ReplayScreen } from './ui/ReplayScreen.tsx'
import { StatusBar } from './ui/StatusBar.tsx'
import { startUp, type StartUp } from './ui/start-up.ts'
import { useAutosave } from './ui/useAutosave.ts'
import { useSimulation } from './ui/useSimulation.ts'
import { WelcomeBack } from './ui/WelcomeBack.tsx'

/** Put the seed in the address bar, so the island can be shared. */
function showSeedInUrl(seed: number): void {
  const url = new URL(window.location.href)
  url.searchParams.set('seed', String(seed))
  window.history.replaceState(null, '', url)
}

/** Opens the saved island (reading IndexedDB is async), then shows it. */
function App() {
  const [started, setStarted] = useState<StartUp | null>(null)

  useEffect(() => {
    let cancelled = false
    void startUp().then((result) => {
      if (!cancelled) setStarted(result)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (!started) return <p className="loading">Waking up the island…</p>
  return <Island started={started} />
}

function Island({ started }: { started: StartUp }) {
  const { store, opened } = started
  const [controller] = useState(() => {
    const c = new SimulationController(started.seed)
    c.load(opened.world, opened.speed)
    return c
  })
  const [away, setAway] = useState<CatchUpResult | null>(opened.away)
  const [notice, setNotice] = useState<string | null>(opened.notice)
  const snapshot = useSimulation(controller)
  const [watching, setWatching] = useState<{ replay: Replay; wasPaused: boolean } | null>(null)
  const saves = useAutosave(controller, store, setAway)

  useEffect(() => showSeedInUrl(snapshot.seed), [snapshot.seed])

  // Hold the island still while the "While you were away" dialog is open.
  useEffect(() => {
    if (away) controller.setPaused(true)
  }, [away, controller])

  // Development only: lets test scripts drive the island (never in the public build).
  // Set in an effect, not in useState, because StrictMode runs initializers twice.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { isla: SimulationController }).isla = controller
  }, [controller])

  /** Save this island, then open the one for `seed` (resuming it if it was played before). */
  const newIsland = useCallback(
    async (seed: number) => {
      await saves.save()
      const next = await openIsland(store, seed, Date.now())
      controller.load(next.world, next.speed)
      setAway(next.away)
      setNotice(next.notice)
    },
    [controller, saves, store],
  )

  const closeAway = useCallback(() => {
    setAway(null)
    controller.setPaused(false)
  }, [controller])

  /** The island waits, saved, while a replay is on screen. */
  const watch = (replay: Replay) => {
    const wasPaused = controller.getSnapshot().paused
    controller.setPaused(true)
    void saves.save()
    setNotice(null)
    setWatching({ replay, wasPaused })
  }

  const closeReplay = () => {
    if (!watching) return
    controller.setPaused(watching.wasPaused)
    setWatching(null)
  }

  // The live island is hidden rather than removed while a replay is shown: removing it
  // would reset the owner panels while Local AI stayed attached to the island.
  return (
    <>
      {watching && <ReplayScreen replay={watching.replay} onClose={closeReplay} />}
      <div className="app" hidden={watching !== null}>
        {!watching && <StatusBar snapshot={snapshot} />}
        <main className="stage">{!watching && <IslandCanvas controller={controller} />}</main>
        {!watching && (
          <Controls controller={controller} snapshot={snapshot} onNewIsland={newIsland} />
        )}
        <aside className="side">
          {notice && (
            <p className="notice" role="status">
              {notice}{' '}
              <button type="button" onClick={() => setNotice(null)}>
                Dismiss
              </button>
            </p>
          )}
          {import.meta.env.DEV && <Minds controller={controller} speed={snapshot.speed} />}
          {import.meta.env.DEV && <Owner controller={controller} />}
          {!watching && <Dashboards island={controller} snapshot={snapshot} />}
          <OpenReplay onOpen={watch} onProblem={setNotice} />
          <p className="about">
            Six AI villagers with no memories, no rules and no shared language. They think with
            simple rules (RuleBrain); on a local build, they can think with a free local AI model.
            Everything runs on your computer, for free.
          </p>
        </aside>
        {away && !watching && <WelcomeBack away={away} onClose={closeAway} />}
      </div>
    </>
  )
}

export default App
