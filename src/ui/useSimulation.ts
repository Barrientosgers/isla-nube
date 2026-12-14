import { useSyncExternalStore } from 'react'
import type { Snapshot } from '../sim/controller.ts'
import type { IslandView } from '../sim/view.ts'

/**
 * Subscribe a component to the controller. React re-renders only when the
 * snapshot changes (an hour passes, pause, speed...), not on every frame.
 */
export function useSimulation(controller: IslandView): Snapshot {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot)
}
