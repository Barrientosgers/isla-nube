/**
 * SimulationController: runs the island in the browser, outside React.
 *
 * Fixed timestep: real time accumulates, and each whole game hour runs one
 * engine step. Between steps, `progress` (0..1) tells the renderer how far into
 * the next hour we are, so movement can be drawn smoothly.
 *
 * React reads it through subscribe/getSnapshot (useSyncExternalStore): the
 * snapshot is a small immutable object rebuilt only when something visible
 * in the controls changes, never 60 times a second.
 */

import { ruleReply } from '../brains/creator-talk.ts'
import { decideWhispersByRule } from '../brains/rule-brain.ts'
import { allRuleBrains, runHourSync, type BrainMap } from '../brains/runner.ts'
import type { SyncBrain } from '../brains/brain.ts'
import {
  VILLAGER_IDS,
  clockAt,
  createWorld,
  type EventKind,
  type LogEntry,
  type VisitorAction,
  type VisitorLook,
  type VisitorResult,
  arriveVisitor,
  isVisitorFree,
  leaveVisitor,
  setLanguage,
  revealVisitor,
  sayToVillager,
  answerVisitor,
  type VillagerId,
  type WorldState,
  sendWhisper,
  command,
  performMiracle,
  prophesy,
  setObedience,
  type CommandKind,
  type MiracleKind,
  type Obedience,
  type ProphecyKind,
  triggerEvent,
  type MindResult,
} from '../engine/index.ts'
import { positionOf, visitorPosition, type Point } from '../render/layout.ts'
import type { Mood } from '../brains/prompts.ts'
import { describe, whisperThought } from './happenings.ts'
import type { IslandView } from './view.ts'

/** A fresh random seed for a new island (UI only; the engine never uses Math.random). */
export const randomSeed = () => Math.floor(Math.random() * 1_000_000) + 1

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
const EPSILON = 1e-6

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

/**
 * Something that thinks in the background for some villagers (the AI
 * coprocessor). The controller only tells it when an hour begins and ends; it
 * never waits for it.
 */
export interface MindsHook {
  beforeHour(world: WorldState): void
  afterHour(world: WorldState, entries: readonly LogEntry[]): void
  /** Whether it will decide about this villager's waiting whisper. */
  handlesWhisper(id: VillagerId, world: WorldState): boolean
  /** Words for the angel's report, or null if the model cannot give any. */
  narrate(mood: Mood, tick: number): Promise<string | null>
  /** A villager's answer to the newcomer, or null if the model cannot give any. */
  reply(world: WorldState, id: VillagerId, text: string): Promise<string | null>
  /** The island changed: drop anything that belonged to the old one. */
  forget(): void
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

export class SimulationController implements IslandView {
  world!: WorldState
  /** Villager positions (map units) before the last step, for interpolation. */
  previous!: Record<VillagerId, Point>
  previousVisitor: Point | null = null
  thoughts: Partial<Record<VillagerId, Thought>> = {}
  /** Total real time this controller has been advanced, in ms. */
  elapsedMs = 0
  /** Game-time milliseconds accumulated toward the next hour (1000 = one hour at 1x). */
  private carryMs = 0
  private paused = false
  private speed: Speed = 1
  private choice: VisitorAction | null = null
  private holding = false
  private replying: VillagerId | null = null
  private selected: VillagerId | null = null
  private happenings: Happening[] = []
  private nextHappeningId = 1
  private listeners = new Set<() => void>()
  private tickListeners = new Set<(tick: number) => void>()
  private snapshot!: Snapshot
  private readonly brains: BrainMap<SyncBrain>
  private minds: MindsHook | null = null

  constructor(seed: number, brains: BrainMap<SyncBrain> = allRuleBrains()) {
    this.brains = brains
    this.reset(seed)
  }

  /** Plug in (or, with null, remove) the background thinker. Dev builds only, for now. */
  attachMinds(minds: MindsHook | null): void {
    this.minds = minds
  }

  /** Start a brand-new island. */
  reset(seed: number): void {
    this.minds?.forget()
    this.world = createWorld(seed)
    this.previous = this.positions()
    this.previousVisitor = visitorPosition(this.world)
    this.thoughts = {}
    this.happenings = []
    this.choice = null
    this.replying = null
    this.carryMs = 0
    this.publish()
  }

  /**
   * Continue an island from a saved (and possibly caught-up) world. The
   * controller takes ownership of `world` and mutates it from here on.
   * Per-session extras (thought bubbles, the ticker) start empty.
   */
  load(world: WorldState, speed: number = 1): void {
    this.minds?.forget()
    this.world = world
    this.speed = SPEEDS.find((s) => s === speed) ?? 1
    this.previous = this.positions()
    this.previousVisitor = visitorPosition(this.world)
    this.thoughts = {}
    this.happenings = []
    this.choice = null
    this.replying = null
    this.carryMs = 0
    this.publish()
  }

  /** What a save needs besides the world. */
  get settings(): { speed: number } {
    return { speed: this.speed }
  }

  /**
   * Call `listener` after each batch of simulated hours, with the new tick. A
   * batch is one animation frame, one step, or one "next day". Returns an
   * unsubscribe function. Used for autosave.
   */
  onTick(listener: (tick: number) => void): () => void {
    this.tickListeners.add(listener)
    return () => this.tickListeners.delete(listener)
  }

  /** 0..1: how far we are into the next game hour. */
  get progress(): number {
    return Math.min(1, this.carryMs / MS_PER_HOUR)
  }

  /**
   * Called every animation frame with the real milliseconds since the last
   * frame. Runs as many whole hours as the speed allows. Returns hours run.
   */
  advance(dtMs: number): number {
    const dt = Math.min(Math.max(0, dtMs), MAX_FRAME_MS)
    this.elapsedMs += dt
    if (this.paused) return 0
    this.carryMs += dt * this.speed
    let hours = 0
    // The small tolerance absorbs floating-point drift (0.1 + 0.2 !== 0.3).
    while (this.carryMs >= MS_PER_HOUR - EPSILON && hours < MAX_HOURS_PER_FRAME) {
      if (this.waitingForOwner()) {
        this.carryMs = 0
        break
      }
      this.carryMs = Math.max(0, this.carryMs - MS_PER_HOUR)
      this.runOneHour()
      hours++
    }
    if (hours === MAX_HOURS_PER_FRAME) this.carryMs = Math.min(this.carryMs, MS_PER_HOUR * 0.99)
    if (hours > 0) this.hoursPassed()
    return hours
  }

  /** Run exactly one hour now (the "step" button). */
  stepHour(): void {
    this.runOneHour()
    this.carryMs = 0
    this.hoursPassed()
  }

  /** Run until the next morning (at least one hour, at most a day). */
  nextMorning(): void {
    for (let i = 0; i < 24; i++) {
      this.runOneHour()
      if (clockAt(this.world.tick).hour === MORNING_HOUR) break
    }
    this.carryMs = 0
    this.hoursPassed()
  }

  /** The owner whispers to a villager. They decide on a later island hour. */
  whisper(to: VillagerId, text: string): MindResult {
    const result = sendWhisper(this.world, to, text)
    if (result.ok) this.hoursPassed()
    return result
  }

  /** The owner starts an event now. False if that kind is already happening. */
  startEvent(kind: EventKind): boolean {
    return this.actAsOwner((world) => triggerEvent(world, kind, undefined, true))
  }

  miracle(kind: MiracleKind): boolean {
    return this.actAsOwner((world) => performMiracle(world, kind).ok)
  }

  prophesy(kind: ProphecyKind): boolean {
    return this.actAsOwner((world) => prophesy(world, kind).ok)
  }

  command(kind: CommandKind): boolean {
    return this.actAsOwner((world) => command(world, kind).ok)
  }

  setObedience(obedience: Obedience): void {
    this.actAsOwner((world) => {
      setObedience(world, obedience)
      return true
    })
  }

  /** The owner joins the island as an ordinary newcomer. */
  arrive(name: string, look: VisitorLook): VisitorResult {
    let result: VisitorResult = { ok: false, reason: '' }
    this.actAsOwner((world) => (result = arriveVisitor(world, name, look)).ok)
    return result
  }

  leave(): void {
    this.choice = null
    this.actAsOwner((world) => leaveVisitor(world).ok)
  }

  /** Turn the island's own language on or off. Anyone may; it is not an owner action. */
  setLanguage(on: boolean): void {
    setLanguage(this.world, on)
    this.hoursPassed()
  }

  /** Tell the island who the newcomer really is. It cannot be undone. */
  reveal(): void {
    this.actAsOwner((world) => revealVisitor(world).ok)
  }

  /** What the visitor will do next hour (null: look after themselves). */
  choose(action: VisitorAction | null): void {
    this.choice = action
    this.publish()
  }

  /**
   * Say something to a villager and wait for the answer: the model's words when
   * Local AI can give them, otherwise a fixed reply.
   */
  async say(to: VillagerId, text: string): Promise<boolean> {
    if (this.replying) return false
    const world = this.world
    if (!this.actAsOwner((w) => sayToVillager(w, to, text).ok)) return false
    const said = world.log[world.log.length - 1]
    const words = said?.type === 'visitor-said' ? said.text : ''
    this.replying = to
    this.publish()
    const answer = (await this.minds?.reply(world, to, words)) ?? ruleReply(world, to, words)
    // Another island may have been opened while the villager was thinking.
    if (this.world !== world) return false
    this.replying = null
    this.actAsOwner((w) => answerVisitor(w, to, answer).ok)
    this.publish()
    return true
  }

  /** Whether the island should wait whenever the visitor has nothing to do. */
  setHolding(holding: boolean): void {
    this.holding = holding
    this.publish()
  }

  /** Open (or, with null, close) the inspector for a villager. */
  select(id: VillagerId | null): void {
    if (id === this.selected) return
    this.selected = id
    this.publish()
  }

  setSpeed(speed: Speed): void {
    this.speed = speed
    this.publish()
  }

  setPaused(paused: boolean): void {
    this.paused = paused
    this.publish()
  }

  togglePause(): void {
    this.setPaused(!this.paused)
  }

  /** A thought that should currently be shown as a bubble, if any. */
  visibleThought(id: VillagerId): string | null {
    const t = this.thoughts[id]
    return t && this.elapsedMs - t.atMs < BUBBLE_MS ? t.text : null
  }

  // --- React bridge (useSyncExternalStore) --------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): Snapshot => this.snapshot

  // --- Internals -----------------------------------------------------------

  private waitingForOwner(): boolean {
    return this.holding && this.choice === null && isVisitorFree(this.world)
  }

  private positions(): Record<VillagerId, Point> {
    const out = {} as Record<VillagerId, Point>
    for (const id of VILLAGER_IDS) out[id] = positionOf(this.world, id)
    return out
  }

  private runOneHour(): void {
    this.previous = this.positions()
    this.previousVisitor = visitorPosition(this.world)
    const before = this.world.log.length
    // Answers that arrived since the last hour are applied now, before anyone decides.
    this.minds?.beforeHour(this.world)
    decideWhispersByRule(this.world, (id) => this.minds?.handlesWhisper(id, this.world) ?? false)
    const settled = this.world.log.slice(before)
    const visitor = this.choice ?? undefined
    this.choice = null
    const { decisions, entries } = runHourSync(this.world, this.brains, { visitor })
    this.minds?.afterHour(this.world, entries)
    for (const id of VILLAGER_IDS) {
      const d = decisions[id]
      const quiet = d?.action.type === 'idle' || d?.action.type === 'sleep'
      const held = this.thoughts[id]?.held && this.visibleThought(id) !== null
      if (d && !quiet && !held && d.thought !== this.thoughts[id]?.text) {
        this.thoughts[id] = { text: d.thought, atMs: this.elapsedMs }
      }
    }
    for (const entry of settled) {
      if (entry.type !== 'whisper-decided') continue
      const text = whisperThought(entry)
      this.thoughts[entry.villager] = { text, atMs: this.elapsedMs, held: true }
    }
    this.showSpeech([...settled, ...entries])
    this.tellHappenings([...settled, ...entries])
  }

  /** The angel's opening to a report, when Local AI is on. */
  narrate(mood: Mood): Promise<string | null> {
    return this.minds?.narrate(mood, this.world.tick) ?? Promise.resolve(null)
  }

  /** Do something to the island between hours, and show it at once if it worked. */
  private actAsOwner(act: (world: WorldState) => boolean): boolean {
    const before = this.world.log.length
    if (!act(this.world)) return false
    // A villager who speaks up about the newcomer says it on the map too.
    this.showSpeech(this.world.log.slice(before))
    this.tellHappenings(this.world.log.slice(before))
    this.hoursPassed()
    return true
  }

  /** Put what was said aloud into bubbles: island words while the language is on. */
  private showSpeech(entries: readonly LogEntry[]): void {
    const on = this.world.language.on
    const show = (id: VillagerId, text: string) => {
      this.thoughts[id] = { text, atMs: this.elapsedMs, held: true }
    }
    for (const e of entries) {
      if (e.type === 'visitor-answered') show(e.villager, (on && e.island) || e.text)
      else if (on && e.type === 'spoke') show(e.from, e.island)
      else if (on && e.type === 'said' && e.island) show(e.from, e.island)
    }
  }

  private tellHappenings(entries: readonly LogEntry[]): void {
    for (const entry of entries) {
      const text = describe(entry)
      if (text) this.happenings.unshift({ id: this.nextHappeningId++, tick: entry.tick, text })
    }
    this.happenings.length = Math.min(this.happenings.length, TICKER_SIZE)
  }

  private hoursPassed(): void {
    this.publish()
    for (const listener of this.tickListeners) listener(this.world.tick)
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
      choice: this.choice,
      holding: this.holding,
      replying: this.replying,
      language: this.world.language.on,
    }
    for (const listener of this.listeners) listener()
  }
}
