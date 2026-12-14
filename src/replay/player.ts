/**
 * Plays a replay back, with the same interface as the live island.
 *
 * Going forward applies one frame at a time. Going back rebuilds from the
 * start, which is quick: a frame is only what changed in one hour.
 */

import { clockAt, VILLAGER_IDS, type VillagerId, type WorldState } from '../engine/index.ts'
import { positionOf, type Point } from '../render/layout.ts'
import {
  BUBBLE_MS,
  MAX_FRAME_MS,
  MAX_HOURS_PER_FRAME,
  MORNING_HOUR,
  MS_PER_HOUR,
  SPEEDS,
  TICKER_SIZE,
  type Happening,
  type Snapshot,
  type Speed,
  type Thought,
} from '../sim/controller.ts'
import { describe } from '../sim/happenings.ts'
import type { IslandView } from '../sim/view.ts'
import { worldAt, type Frame, type Replay } from './format.ts'
import { applyPatch } from './patch.ts'

const EPSILON = 1e-6

export class ReplayPlayer implements IslandView {
  readonly replay: Replay
  world!: WorldState
  previous!: Record<VillagerId, Point>
  readonly previousVisitor = null
  thoughts: Partial<Record<VillagerId, Thought>> = {}
  elapsedMs = 0
  /** Frames applied so far: 0 is the start. */
  hour = 0
  private carryMs = 0
  private paused = false
  private speed: Speed = 1
  private selected: VillagerId | null = null
  /** Whether the viewer wants the island's own words. Only changes what is shown. */
  private language = false
  private happenings: Happening[] = []
  private nextHappeningId = 1
  private listeners = new Set<() => void>()
  private snapshot!: Snapshot

  constructor(replay: Replay) {
    this.replay = replay
    this.rebuild(0)
    this.publish()
  }

  get length(): number {
    return this.replay.frames.length
  }

  get progress(): number {
    return Math.min(1, this.carryMs / MS_PER_HOUR)
  }

  advance(dtMs: number): number {
    const dt = Math.min(Math.max(0, dtMs), MAX_FRAME_MS)
    this.elapsedMs += dt
    if (this.paused) return 0
    this.carryMs += dt * this.speed
    let hours = 0
    while (this.carryMs >= MS_PER_HOUR - EPSILON && hours < MAX_HOURS_PER_FRAME) {
      if (this.hour === this.length) break
      this.carryMs = Math.max(0, this.carryMs - MS_PER_HOUR)
      this.forward()
      hours++
    }
    if (this.hour === this.length) {
      this.carryMs = 0
      this.paused = true
    } else if (hours === MAX_HOURS_PER_FRAME) {
      this.carryMs = Math.min(this.carryMs, MS_PER_HOUR * 0.99)
    }
    if (hours > 0 || this.paused) this.publish()
    return hours
  }

  /** Jump to the island as it was after `hour` frames. */
  seek(hour: number): void {
    const target = Math.min(this.length, Math.max(0, Math.round(hour)))
    if (target === this.hour + 1) this.forward()
    else if (target !== this.hour) this.rebuild(target)
    this.carryMs = 0
    this.publish()
  }

  /** The next morning, or the end. */
  nextMorning(): void {
    let hour = this.hour + 1
    while (hour < this.length && !this.isMorning(hour)) hour++
    this.seek(hour)
  }

  /** The morning before this one, or the start. */
  previousMorning(): void {
    let hour = this.hour - 1
    while (hour > 0 && !this.isMorning(hour)) hour--
    this.seek(hour)
  }

  visibleThought(id: VillagerId): string | null {
    const t = this.thoughts[id]
    return t && this.elapsedMs - t.atMs < BUBBLE_MS ? t.text : null
  }

  select(id: VillagerId | null): void {
    if (id === this.selected) return
    this.selected = id
    this.publish()
  }

  setLanguage(on: boolean): void {
    this.language = on
    this.rebuild(this.hour)
    this.publish()
  }

  setSpeed(speed: Speed): void {
    this.speed = SPEEDS.find((s) => s === speed) ?? 1
    this.publish()
  }

  /** Pressing play at the end starts again from the beginning. */
  togglePause(): void {
    if (this.paused && this.hour === this.length) this.rebuild(0)
    this.paused = !this.paused
    this.publish()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): Snapshot => this.snapshot

  private isMorning(hour: number): boolean {
    return clockAt(this.replay.start.tick + hour).hour === MORNING_HOUR
  }

  private positions(): Record<VillagerId, Point> {
    const out = {} as Record<VillagerId, Point>
    for (const id of VILLAGER_IDS) out[id] = positionOf(this.world, id)
    return out
  }

  /** Apply the next frame. */
  private forward(): void {
    const frame = this.replay.frames[this.hour]
    this.previous = this.positions()
    applyPatch(this.world, frame.patch)
    this.world.language.on = this.language
    for (const entry of frame.entries) this.world.log.push(entry)
    this.hour++
    this.think(frame, this.elapsedMs)
    this.tell(frame)
  }

  private rebuild(hour: number): void {
    this.world = worldAt(this.replay, hour)
    this.world.language.on = this.language
    this.hour = hour
    this.previous = this.positions()
    this.thoughts = {}
    this.happenings = []
    const { frames } = this.replay
    for (let i = 0; i < hour; i++) {
      // Only the hour just reached gets bubbles; older thoughts are for the inspector.
      this.think(frames[i], i === hour - 1 ? this.elapsedMs : -Infinity)
      this.tell(frames[i])
    }
  }

  private think(frame: Frame, atMs: number): void {
    for (const id of VILLAGER_IDS) {
      const thought = frame.thoughts[id]
      if (!thought) continue
      const text = this.language ? thought.text : this.inEnglish(frame, id, thought.text)
      if (text !== null) this.thoughts[id] = { text, atMs, held: thought.held }
    }
  }

  /**
   * Replays are recorded with the island language on. With it switched off, a
   * line the model wrote is shown as written, and a line that only ever existed
   * in island words is left out, as on a live island.
   */
  private inEnglish(frame: Frame, id: VillagerId, text: string): string | null {
    for (const e of frame.entries) {
      if (e.type === 'said' && e.from === id && e.island === text) return e.text
      if (e.type === 'spoke' && e.from === id && e.island === text) return null
    }
    return text
  }

  private tell(frame: Frame): void {
    for (const entry of frame.entries) {
      const text = describe(entry)
      if (text) this.happenings.unshift({ id: this.nextHappeningId++, tick: entry.tick, text })
    }
    this.happenings.length = Math.min(this.happenings.length, TICKER_SIZE)
  }

  private publish(): void {
    this.snapshot = {
      seed: this.world.seed,
      tick: this.world.tick,
      paused: this.paused,
      speed: this.speed,
      happenings: [...this.happenings],
      selected: this.selected,
      events: this.world.activeEvents.map((e) => e.kind),
      choice: null,
      holding: false,
      replying: null,
      language: this.language,
    }
    for (const listener of this.listeners) listener()
  }
}
