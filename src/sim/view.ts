/**
 * What the map and the dashboards need from an island, whether it is running
 * live (SimulationController) or being played back (ReplayPlayer).
 */

import type { VillagerId, WorldState } from '../engine/index.ts'
import type { Point } from '../render/layout.ts'
import type { Snapshot, Speed, Thought } from './controller.ts'

export interface IslandView {
  readonly world: WorldState
  /** Positions before the last hour, for smooth movement. */
  readonly previous: Record<VillagerId, Point>
  readonly previousVisitor: Point | null
  /** 0..1: how far we are into the next hour. */
  readonly progress: number
  /** Real time this island has been shown, in ms. */
  readonly elapsedMs: number
  /** Each villager's latest thought, even after its bubble faded. */
  readonly thoughts: Partial<Record<VillagerId, Thought>>

  advance(dtMs: number): number
  visibleThought(id: VillagerId): string | null
  select(id: VillagerId | null): void
  setLanguage(on: boolean): void
  setSpeed(speed: Speed): void
  togglePause(): void
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => Snapshot
}
