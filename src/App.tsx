import { useEffect, useState } from 'react'
import { SimulationController } from './sim/controller.ts'
import { IslandCanvas } from './ui/IslandCanvas.tsx'

/** The island to show: `?seed=` from the URL, or a random one. */
function initialSeed(): number {
  const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'))
  return Number.isInteger(fromUrl) && fromUrl > 0 ? fromUrl : Math.floor(Math.random() * 1_000_000)
}

function App() {
  const [controller] = useState(() => new SimulationController(initialSeed()))

  // Development only: lets test scripts drive the island (never in the public build).
  // Set in an effect, not in useState, because StrictMode runs initializers twice.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { isla: SimulationController }).isla = controller
  }, [controller])
  return (
    <main className="app">
      <IslandCanvas controller={controller} />
    </main>
  )
}

export default App
