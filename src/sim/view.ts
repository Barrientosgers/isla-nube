/**
 * What the map and the dashboards need from an island, whether it is running
 * live (SimulationController) or being played back (ReplayPlayer).
 */

import type { EventKind, VillagerId, VisitorAction, WorldState } from '../engine/index.ts'
import type { Point } from '../render/layout.ts'

/** 0.5x exists for Local AI: six model-driven villagers need the slower day. */
export const SPEEDS = [0.5, 1, 2, 5, 20] as const
export type Speed = (typeof SPEEDS)[number]

/** Never run more than this many hours in one frame (e.g. after a hidden tab). */
export const MAX_HOURS_PER_FRAME = 20
/** Longest frame we accept, in ms; longer gaps are treated as this. */
export const MAX_FRAME_MS = 250
/** How long a speech bubble stays visible, in real ms. */
export const BUBBLE_MS = 2500
/** How many recent happenings the ticker keeps. */
export const TICKER_SIZE = 8
/** Hour the island wakes up, for "next morning". */
export const MORNING_HOUR = 6
/** Real ms per game hour at 1x speed. */
export const MS_PER_HOUR = 1000
export interface Thought {
  text: string
  /** Real time (controller ms) when it appeared. */
  atMs: number
  /** Stays up for its full time, instead of giving way to the next hour's thought. */
  held?: boolean
}

export interface Happening {
  id: number
  tick: number
  text: string
}

export interface Snapshot {
  seed: number
  tick: number
  paused: boolean
  speed: Speed
  happenings: Happening[]
  /** The villager whose inspector is open, if any. */
  selected: VillagerId | null
  /** Weather and other ongoing events, for the status bar. */
  events: EventKind[]
  /** What the owner chose for their visitor to do next hour. */
  choice: VisitorAction | null
  /** The island waits for the owner to choose before the next hour. */
  holding: boolean
  /** The villager whose answer to the owner is on its way. */
  replying: VillagerId | null
  /** Whether the villagers are speaking their own language. */
  language: boolean
}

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
