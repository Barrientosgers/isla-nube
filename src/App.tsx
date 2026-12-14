import { useCallback, useEffect, useState } from 'react'
import type { CatchUpResult } from './sim/catch-up.ts'
import { SimulationController } from './sim/controller.ts'
import { openIsland } from './sim/session.ts'
import { Controls } from './ui/Controls.tsx'
import { Conversations } from './ui/Conversations.tsx'
import { History } from './ui/History.tsx'
import { IslandCanvas } from './ui/IslandCanvas.tsx'
import { Minds } from './ui/Minds.tsx'
import { Owner } from './ui/Owner.tsx'
import { Inspector } from './ui/Inspector.tsx'
import { StatusBar } from './ui/StatusBar.tsx'
import { RelationshipWeb } from './ui/RelationshipWeb.tsx'
import { Tabs, type TabDef } from './ui/Tabs.tsx'
import { Ticker } from './ui/Ticker.tsx'
import { Times } from './ui/Times.tsx'
import { Words } from './ui/Words.tsx'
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

const TABS = [
  { id: 'villagers', label: 'Villagers' },
  { id: 'happenings', label: 'Happenings' },
  { id: 'conversations', label: 'Chats' },
  { id: 'words', label: 'Words' },
  { id: 'times', label: 'Times' },
  { id: 'web', label: 'Web' },
  { id: 'history', label: 'History' },
] as const satisfies readonly TabDef<string>[]

type TabId = (typeof TABS)[number]['id']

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
  const [tab, setTab] = useState<TabId>('happenings')
  const saves = useAutosave(controller, store, setAway)

  useEffect(() => showSeedInUrl(snapshot.seed), [snapshot.seed])

  // Clicking a villager on the map shows their inspector. Adjusting state while rendering
  // (instead of in an effect) avoids a second, wasted render.
  const [seenSelected, setSeenSelected] = useState(snapshot.selected)
  if (snapshot.selected !== seenSelected) {
    setSeenSelected(snapshot.selected)
    if (snapshot.selected) setTab('villagers')
  }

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
        {import.meta.env.DEV && <Minds controller={controller} speed={snapshot.speed} />}
        {import.meta.env.DEV && <Owner controller={controller} />}
        <Tabs tabs={TABS} active={tab} onChange={setTab} label="Island dashboards">
          {tab === 'villagers' && <Inspector controller={controller} snapshot={snapshot} />}
          {tab === 'happenings' && <Ticker snapshot={snapshot} />}
          {tab === 'conversations' && (
            <Conversations
              log={controller.world.log}
              island={snapshot.language ? controller.world.translator : null}
            />
          )}
          {tab === 'words' && <Words controller={controller} snapshot={snapshot} />}
          {tab === 'times' && <Times log={controller.world.log} tick={snapshot.tick} />}
          {tab === 'web' && (
            <RelationshipWeb
              relationships={controller.world.relationships}
              log={controller.world.log}
            />
          )}
          {tab === 'history' && <History log={controller.world.log} />}
        </Tabs>
        <p className="about">
          Six AI villagers with no memories, no rules and no shared language. They think with simple
          rules (RuleBrain); on a local build, they can think with a free local AI model. Everything
          runs on your computer, for free.
        </p>
      </aside>
      {away && <WelcomeBack away={away} onClose={closeAway} />}
    </div>
  )
}

export default App
