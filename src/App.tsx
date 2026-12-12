import { useCallback, useEffect, useState } from 'react'
import type { CatchUpResult } from './sim/catch-up.ts'
import { SimulationController } from './sim/controller.ts'
import { openIsland } from './sim/session.ts'
import { Controls } from './ui/Controls.tsx'
import { IslandCanvas } from './ui/IslandCanvas.tsx'
import { Inspector } from './ui/Inspector.tsx'
import { StatusBar } from './ui/StatusBar.tsx'
import { Ticker } from './ui/Ticker.tsx'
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

  return (
    <div className="app">
      <StatusBar snapshot={snapshot} />
      <main className="stage">
        <IslandCanvas controller={controller} />
      </main>
      <Controls controller={controller} snapshot={snapshot} onNewIsland={newIsland} />
      <aside className="side">
        {notice && (
          <p className="notice" role="status">
            {notice}{' '}
            <button type="button" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </p>
        )}
        <Inspector controller={controller} snapshot={snapshot} />
        <Ticker snapshot={snapshot} />
        <p className="about">
          Six AI villagers with no memories, no rules and no shared language. Right now they think
          with simple rules (RuleBrain); local AI models come later. Everything runs in your
          browser, for free.
        </p>
      </aside>
      {away && <WelcomeBack away={away} onClose={closeAway} />}
    </div>
  )
}

export default App
