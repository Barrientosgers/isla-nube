import { useCallback, useEffect, useState } from 'react'
import { SimulationController, randomSeed } from './sim/controller.ts'
import { Controls } from './ui/Controls.tsx'
import { IslandCanvas } from './ui/IslandCanvas.tsx'
import { StatusBar } from './ui/StatusBar.tsx'
import { Ticker } from './ui/Ticker.tsx'
import { useSimulation } from './ui/useSimulation.ts'

/** The island to show: `?seed=` from the URL, or a random one. */
function initialSeed(): number {
  const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'))
  return Number.isInteger(fromUrl) && fromUrl > 0 ? fromUrl : randomSeed()
}

/** Put the seed in the address bar, so the island can be shared. */
function showSeedInUrl(seed: number): void {
  const url = new URL(window.location.href)
  url.searchParams.set('seed', String(seed))
  window.history.replaceState(null, '', url)
}

function App() {
  const [controller] = useState(() => new SimulationController(initialSeed()))
  const snapshot = useSimulation(controller)

  useEffect(() => showSeedInUrl(snapshot.seed), [snapshot.seed])

  // Development only: lets test scripts drive the island (never in the public build).
  // Set in an effect, not in useState, because StrictMode runs initializers twice.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { isla: SimulationController }).isla = controller
  }, [controller])

  const newIsland = useCallback((seed: number) => controller.reset(seed), [controller])

  return (
    <div className="app">
      <StatusBar snapshot={snapshot} />
      <main className="stage">
        <IslandCanvas controller={controller} />
      </main>
      <Controls controller={controller} snapshot={snapshot} onNewIsland={newIsland} />
      <aside className="side">
        <Ticker snapshot={snapshot} />
        <p className="about">
          Six AI villagers with no memories, no rules and no shared language. Right now they think
          with simple rules (RuleBrain); local AI models come later. Everything runs in your
          browser, for free.
        </p>
      </aside>
    </div>
  )
}

export default App
