import { useSyncExternalStore } from 'react'
import type { SimulationController, Snapshot } from '../sim/controller.ts'

/**
 * Subscribe a component to the controller. React re-renders only when the
 * snapshot changes (an hour passes, pause, speed...), not on every frame.
 */
export function useSimulation(controller: SimulationController): Snapshot {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot)
}
