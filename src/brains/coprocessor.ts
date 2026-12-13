/**
 * The AI coprocessor: lets a few villagers use a local model for the moments that
 * matter, without ever blocking the island.
 *
 *   RuleBrain still picks every routine hour. The model is only asked for
 *     - what to make of a whisper (believe, keep or pass on)
 *     - a morning plan        (a focus from a fixed menu)
 *     - what is said aloud    (when an AI villager talks to someone)
 *     - a nightly diary entry
 *
 * How it stays safe and cheap:
 *   - Jobs run ONE AT A TIME in the background. The island never waits.
 *   - Answers are applied at the START of the next hour (`beforeHour`), through the
 *     engine's validating functions. A brain only proposes; the engine decides.
 *   - A cap on model calls per island day, and a pause. Either way, rules carry on.
 *   - If the model fails repeatedly, the coprocessor switches itself off with a
 *     friendly message and tries again a few island hours later.
 *   - Every call is logged (kind, outcome, attempts, milliseconds).
 *   - Time here is counted in island ticks, so the logic is deterministic in tests.
 */

import {
  CAST,
  VILLAGER_IDS,
  addReflection,
  cleanText,
  setPrayerWords,
  clockAt,
  activePlan,
  pendingWhisper,
  resolveWhisper,
  type Whisper,
  recordSaid,
  setPlan,
  type LogEntry,
  type MindResult,
  type VillagerId,
  type WorldState,
  MAX_SAID,
} from '../engine/index.ts'
import type { ChatResult, Health } from './ollama-client.ts'
import {
  conversationPrompt,
  parseConversation,
  parsePlan,
  parseReflection,
  parseWhisper,
  planPrompt,
  reflectionPrompt,
  whisperPrompt,
  angelPrompt,
  visitorPrompt,
  type Mood,
  type Occasion,
  type Prompt,
} from './prompts.ts'

/** What the coprocessor needs from a model server. `OllamaClient` fits. */
export interface ChatClient {
  health(): Promise<Health>
  chatJson(system: string, user: string): Promise<ChatResult>
  /** Load the model into memory ahead of the first question. Optional. */
  warmUp?(): Promise<boolean>
  /** Free the model's memory. Optional. */
  unload?(): Promise<void>
}

export type JobKind = 'whisper' | 'plan' | 'talk' | 'reflect' | 'angel' | 'reply'

export interface CoprocessorOptions {
  /** Who thinks with the model. */
  villagers: readonly VillagerId[]
  /** Most model calls started per island day. An initial guess, to be tuned from real runs. */
  capPerDay: number
  /** Plain sentences about this villager's day, for the nightly diary. */
  summarizeDay: (world: WorldState, id: VillagerId) => string[]
  /** Real-time clock in ms, for call timing only. */
  now: () => number
  /** Longest wait line. Beyond it, the least important job is dropped. */
  maxQueue: number
  /** After failing, wait this many island hours before checking the server again. */
  retryAfterHours: number
  /** Consecutive failed calls before giving up for a while. */
  maxFailures: number
  /**
   * Most spoken lines asked per island day. At 0.5x a day has room for about 20 calls
   * (estimate), and six plans and six diaries need 12, which leaves some for talk.
   */
  talksPerDay: number
}

export const DEFAULT_COPROCESSOR: CoprocessorOptions = {
  villagers: VILLAGER_IDS,
  capPerDay: 40,
  summarizeDay: () => [],
  now: () => Date.now(),
  maxQueue: 16,
  retryAfterHours: 6,
  maxFailures: 3,
  talksPerDay: 4,
}

export type CoState = 'off' | 'checking' | 'ready' | 'down' | 'no-model'

export interface CoStatus {
  state: CoState
  /** A friendly sentence for the UI. */
  message: string
  callsToday: number
  cap: number
  queued: number
  busy: boolean
  paused: boolean
}

/** One line in the call log. */
export interface CallRecord {
  tick: number
  day: number
  kind: JobKind
  /** Who it was for, or 'angel' for the owner's report. */
  villager: VillagerId | 'angel'
  ok: boolean
  /** Why the call failed, or why a good answer was refused by the engine. */
  note: string
  attempts: number
  ms: number
  /** Whether the engine accepted the answer (null while it waits to be applied). */
  applied: boolean | null
  /** What the model replied, as text (cut short), or '' if it did not. Untrusted. */
  answer: string
}

const MAX_CALL_LOG = 200
const MAX_ANSWER_LOGGED = 400
/** The highest daily cap that can be set. */
export const MAX_CAP = 200
const MAX_OPENING = 300
/**
 * A spoken line older than this many hours no longer fits the moment. At 1x an island hour
 * is one second, and a measured run refused every line at 6 hours, so this is 12.
 */
const TALK_STALE_HOURS = 12
/** Diary entries are written around bedtime. */
const REFLECT_FROM_HOUR = 21
/**
 * From this hour on, ask for tomorrow's plans. Six plans take roughly 7 island hours at
 * 0.5x, so starting at 16:00 lets them arrive before midnight and be in place when the
 * day begins. Asking in the morning left plans landing between 08:00 and 16:00 (measured).
 */
const PLAN_AHEAD_FROM_HOUR = 16
/**
 * A villager chatting every hour would bury the model. One spoken line per speaker per
 * this many hours (the Chats feed already merges chats within three hours).
 */
const TALK_COOLDOWN_HOURS = 3

const whisperKey = (w: Whisper) => `${w.tick}|${w.from}|${w.text}`

/**
 * Lowest runs first. A whisper is the owner waiting to see what happens. A spoken line goes stale within hours, while a diary entry can still
 * be written the next day, so talk is ahead of diaries.
 */
const PRIORITY: Record<JobKind, number> = {
  angel: 0,
  reply: 0,
  whisper: 0,
  plan: 1,
  talk: 2,
  reflect: 3,
}

/** A moment at which an AI villager has something to say. */
interface Speech {
  speaker: VillagerId
  to: VillagerId
  occasion: Occasion
}

interface Job {
  kind: Exclude<JobKind, 'angel' | 'reply'>
  villager: VillagerId
  /** The listener, for talk jobs. */
  to: VillagerId | null
  tick: number
  day: number
  prompt: Prompt
  record: CallRecord
  /** The whisper being weighed, for whisper jobs. */
  whisper: Whisper | null
}

interface Answer {
  job: Job
  value: Record<string, unknown>
  generation: number
}

export class Coprocessor {
  private readonly client: ChatClient
  private readonly options: CoprocessorOptions

  private state: CoState = 'off'
  private message = 'Villagers are thinking with their rules.'
  private generation = 0
  private queue: Job[] = []
  private answers: Answer[] = []
  private running = false
  private waiters: Array<() => void> = []
  private failures = 0
  private retryAtTick = 0
  private capDay = 0
  private cap: number
  private paused = false
  private callsToday = 0
  private lastTick = 0
  private planned: Partial<Record<VillagerId, number>> = {}
  private reflected: Partial<Record<VillagerId, number>> = {}
  private lastTalkAsk: Partial<Record<VillagerId, number>> = {}
  private talksToday = 0
  /** The whisper each villager was last asked about, and whether an answer is still coming. */
  private asked: Partial<Record<VillagerId, { key: string; waiting: boolean }>> = {}
  readonly calls: CallRecord[] = []

  constructor(client: ChatClient, options: Partial<CoprocessorOptions> = {}) {
    this.client = client
    this.options = { ...DEFAULT_COPROCESSOR, ...options }
    this.cap = this.options.capPerDay
  }

  // --- Switching on and off ---------------------------------------------------

  /** Check the server and, if it is ready, start taking jobs. */
  async start(): Promise<CoStatus> {
    const generation = ++this.generation
    this.state = 'checking'
    this.message = 'Looking for Ollama…'
    const health = await this.client.health()
    if (generation !== this.generation) return this.status()
    if (!health.ok) {
      this.goDown(`${health.reason}. Villagers are using their rules.`)
    } else if (!health.hasModel) {
      this.state = 'no-model'
      this.message =
        'Ollama is running but the model is not downloaded yet. Villagers are using their rules.'
    } else {
      // Load the model now, so the first real question is not the one that waits 15 s.
      this.message = 'Loading the model… (about 15 seconds the first time)'
      await this.client.warmUp?.()
      if (generation !== this.generation) return this.status()
      this.state = 'ready'
      this.failures = 0
      this.message = `Local AI is thinking for ${this.names()}.`
    }
    return this.status()
  }

  /**
   * Start over for a different island: forget queued jobs, waiting answers, today's
   * plans and the call count. Answers still on their way are ignored. Stays on.
   */
  forget(): void {
    this.generation++
    this.queue = []
    this.answers = []
    this.planned = {}
    this.reflected = {}
    this.lastTalkAsk = {}
    this.talksToday = 0
    this.asked = {}
    this.capDay = 0
    this.callsToday = 0
  }

  /** Switch off. Answers still on their way are ignored. */
  stop(): void {
    this.generation++
    this.state = 'off'
    this.message = 'Villagers are thinking with their rules.'
    this.queue = []
    this.answers = []
    this.asked = {}
    this.failures = 0
    void this.client.unload?.()
  }

  // --- Budget controls ---------------------------------------------------------

  /** Change the most model calls started per island day (0 to MAX_CAP). */
  setCap(cap: number): void {
    if (!Number.isFinite(cap)) return
    this.cap = Math.min(MAX_CAP, Math.max(0, Math.round(cap)))
  }

  /**
   * Stop asking the model, or start again, without unloading it. Rules carry on.
   * A call already on its way finishes, and its answer is still used.
   */
  setPaused(paused: boolean): void {
    this.paused = paused
    if (paused) this.dropQueue('dropped: AI paused')
    else this.pump()
  }

  status(): CoStatus {
    return {
      state: this.state,
      message: this.statusMessage(),
      callsToday: this.callsToday,
      cap: this.cap,
      queued: this.queue.length,
      busy: this.running,
      paused: this.paused,
    }
  }

  /** Resolves when no job is running or waiting. For tests and for pausing cleanly. */
  idle(): Promise<void> {
    if (!this.running && this.queue.length === 0) return Promise.resolve()
    return new Promise((resolve) => this.waiters.push(resolve))
  }

  /**
   * Whether the model is going to decide about this villager's waiting whisper. If
   * not (off, down, over the cap, or a failed call), the rules decide instead.
   */
  handlesWhisper(id: VillagerId, world: WorldState): boolean {
    if (!this.options.villagers.includes(id)) return false
    if (this.paused) return false
    if (this.state === 'checking') return true
    if (this.state !== 'ready') return false
    const whisper = pendingWhisper(world, id)
    const asked = this.asked[id]
    return !!whisper && !!asked?.waiting && asked.key === whisperKey(whisper)
  }

  // --- The owner's report ------------------------------------------------------

  /**
   * Ask for the angel's opening to a report. Null if the model is off, paused,
   * over the limit or fails.
   */
  narrate(mood: Mood, tick: number): Promise<string | null> {
    return this.askNow('angel', 'angel', tick, angelPrompt(mood), 'opening', MAX_OPENING)
  }

  /** What a villager answers the newcomer. Null as for `narrate`. */
  reply(world: WorldState, id: VillagerId, text: string): Promise<string | null> {
    if (!this.options.villagers.includes(id)) return Promise.resolve(null)
    const prompt = visitorPrompt(world, id, text)
    return this.askNow('reply', id, world.tick, prompt, 'say', MAX_SAID)
  }

  /**
   * A call the owner is waiting for: it goes straight to the model, ahead of the
   * villagers' queue. It counts against the daily limit and is logged.
   */
  private async askNow(
    kind: 'angel' | 'reply',
    villager: VillagerId | 'angel',
    tick: number,
    prompt: Prompt,
    key: string,
    max: number,
  ): Promise<string | null> {
    if (this.state !== 'ready' || this.paused || this.callsToday >= this.cap) return null
    this.callsToday++
    const startedAt = this.options.now()
    const result = await this.client
      .chatJson(prompt.system, prompt.user)
      .catch((): ChatResult => ({ ok: false, reason: 'the call failed unexpectedly', attempts: 1 }))
    const words = result.ok ? cleanText(result.value[key], max) : null
    this.log({
      tick,
      day: clockAt(tick).day,
      kind,
      villager,
      ok: result.ok,
      note: result.ok ? 'answered' : result.reason,
      attempts: result.attempts,
      ms: Math.round(this.options.now() - startedAt),
      applied: words !== null,
      answer: result.ok ? JSON.stringify(result.value).slice(0, MAX_ANSWER_LOGGED) : '',
    })
    return words
  }

  // --- The two hooks the controller calls each hour ----------------------------

  /**
   * Call once at the start of every hour, before the brains decide. Applies the
   * answers that arrived, then asks for whatever the clock calls for.
   */
  beforeHour(world: WorldState): void {
    const clock = clockAt(world.tick)
    this.lastTick = world.tick
    if (clock.day !== this.capDay) {
      this.capDay = clock.day
      this.callsToday = 0
      this.talksToday = 0
    }

    this.applyAnswers(world)

    if (this.state === 'down' && world.tick >= this.retryAtTick && !this.running) {
      void this.start().then(() => this.pump())
    }
    if (this.state !== 'ready' || this.paused) return

    for (const id of this.options.villagers) {
      this.askAboutWhisper(world, id)
      if (!clock.isNight && this.planned[id] !== clock.day && !activePlan(world, id)) {
        // No plan for today yet (first day, or the AI was just switched on): ask now.
        if (this.enqueue('plan', id, null, world, planPrompt(world, id), clock.day))
          this.planned[id] = clock.day
      } else if (
        this.planned[id] === clock.day &&
        clock.hour >= PLAN_AHEAD_FROM_HOUR &&
        this.planned[id] !== clock.day + 1
      ) {
        // Today is covered: plan tomorrow while the model has spare time.
        const prompt = planPrompt(world, id, 'tomorrow')
        if (this.enqueue('plan', id, null, world, prompt, clock.day + 1))
          this.planned[id] = clock.day + 1
      }
      if (clock.hour >= REFLECT_FROM_HOUR && this.reflected[id] !== clock.day) {
        const events = this.options.summarizeDay(world, id)
        if (this.enqueue('reflect', id, null, world, reflectionPrompt(world, id, events)))
          this.reflected[id] = clock.day
      }
    }
    this.pump()
  }

  /**
   * Call after each hour with that hour's log entries: AI villagers who just chatted, traded
   * or performed get words. Chats alone were too rare (3 in 6 measured island days).
   */
  afterHour(world: WorldState, entries: readonly LogEntry[]): void {
    if (this.state !== 'ready' || this.paused) return
    const asked = new Set<string>()
    for (const e of entries) {
      const speech = this.speechIn(e)
      if (!speech) continue
      if (this.talksToday >= this.options.talksPerDay) break
      const { speaker, to, occasion } = speech
      const last = this.lastTalkAsk[speaker]
      if (last !== undefined && world.tick - last < TALK_COOLDOWN_HOURS) continue
      const key = `${speaker}>${to}`
      if (asked.has(key)) continue
      asked.add(key)
      const prompt = conversationPrompt(world, speaker, to, occasion)
      if (!this.enqueue('talk', speaker, to, world, prompt)) continue
      this.lastTalkAsk[speaker] = world.tick
      this.talksToday++
    }
    this.pump()
  }

  // --- Internals ---------------------------------------------------------------

  /** Ask once about each waiting whisper. */
  private askAboutWhisper(world: WorldState, id: VillagerId): void {
    const whisper = pendingWhisper(world, id)
    if (!whisper) return
    const key = whisperKey(whisper)
    if (this.asked[id]?.key === key) return
    this.asked[id] = { key, waiting: true }
    const prompt = whisperPrompt(world, id, whisper)
    this.enqueue('whisper', id, null, world, prompt, undefined, whisper)
  }

  /** No answer is coming for this job: let the rules decide its whisper. */
  private giveUp(job: Job): void {
    const asked = this.asked[job.villager]
    if (job.whisper && asked?.key === whisperKey(job.whisper)) asked.waiting = false
  }

  /** Who, if anyone, among the AI villagers would speak at this moment, and to whom. */
  private speechIn(e: LogEntry): Speech | null {
    const thinks = (id: VillagerId) => this.options.villagers.includes(id)
    if (e.type === 'action' && e.action.type === 'talk') {
      if (!thinks(e.villager)) return null
      return { speaker: e.villager, to: e.action.with, occasion: { kind: 'chat' } }
    }
    if (e.type === 'trade') {
      if (thinks(e.from))
        return {
          speaker: e.from,
          to: e.to,
          occasion: { kind: 'trade', gave: e.give, got: e.get },
        }
      if (thinks(e.to))
        return {
          speaker: e.to,
          to: e.from,
          occasion: { kind: 'trade', gave: e.get, got: e.give },
        }
      return null
    }
    if (e.type === 'performance') {
      const occasion: Occasion = { kind: 'performance', festival: e.festival }
      const listener = e.audience[0]
      if (thinks(e.by)) return listener ? { speaker: e.by, to: listener, occasion } : null
      // Someone else is playing: an AI listener may say something to them.
      const fan = e.audience.find(thinks)
      return fan ? { speaker: fan, to: e.by, occasion: { kind: 'chat' } } : null
    }
    return null
  }

  private names(): string {
    if (this.options.villagers.length === VILLAGER_IDS.length) return 'all six villagers'
    const names = this.options.villagers.map((id) => CAST[id].name)
    return names.length > 1
      ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
      : names.join('')
  }

  private goDown(message: string): void {
    this.state = 'down'
    this.message = message
    this.queue = []
    this.asked = {}
    this.retryAtTick = this.lastTick + this.options.retryAfterHours
  }

  private enqueue(
    kind: Job['kind'],
    villager: VillagerId,
    to: VillagerId | null,
    world: WorldState,
    prompt: Prompt,
    forDay?: number,
    whisper: Whisper | null = null,
  ): boolean {
    if (this.callsToday + this.queue.length >= this.cap) {
      const asked = this.asked[villager]
      if (kind === 'whisper' && asked) asked.waiting = false
      return false
    }
    const clock = clockAt(world.tick)
    const record: CallRecord = {
      tick: world.tick,
      day: clock.day,
      kind,
      villager,
      ok: false,
      note: 'waiting',
      attempts: 0,
      ms: 0,
      applied: null,
      answer: '',
    }
    // `day` is the day the answer is meant for: tomorrow, for a plan asked in the evening.
    const day = forDay ?? clock.day
    this.queue.push({ kind, villager, to, tick: world.tick, day, prompt, record, whisper })
    // Most important first; ties keep arrival order (sort is stable).
    this.queue.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind])
    while (this.queue.length > this.options.maxQueue) {
      const dropped = this.queue.pop()
      if (!dropped) break
      dropped.record.note = 'dropped: too many waiting'
      this.giveUp(dropped)
      this.log(dropped.record)
    }
    return true
  }

  private statusMessage(): string {
    if (this.state !== 'ready') return this.message
    if (this.paused) return 'Local AI is paused. Villagers are using their rules.'
    if (this.callsToday >= this.cap)
      return `Daily AI limit reached (${this.cap} calls). Rules carry on until tomorrow.`
    return this.message
  }

  /** Empty the queue, so that what was dropped can be asked again later. */
  private dropQueue(note: string): void {
    for (const job of this.queue) {
      job.record.note = note
      this.log(job.record)
      if (job.kind === 'plan') delete this.planned[job.villager]
      if (job.kind === 'reflect') delete this.reflected[job.villager]
      if (job.kind === 'whisper') delete this.asked[job.villager]
      if (job.kind === 'talk') this.talksToday = Math.max(0, this.talksToday - 1)
    }
    this.queue = []
    this.wake()
  }

  private log(record: CallRecord): void {
    this.calls.push(record)
    if (this.calls.length > MAX_CALL_LOG) this.calls.splice(0, this.calls.length - MAX_CALL_LOG)
  }

  private pump(): void {
    if (this.running || this.state !== 'ready' || this.paused) {
      this.wake()
      return
    }
    const job = this.queue.shift()
    if (!job) {
      this.wake()
      return
    }
    if (this.callsToday >= this.cap) {
      this.queue.unshift(job)
      this.dropQueue('dropped: daily limit reached')
      return
    }

    this.callsToday++
    this.running = true
    const generation = this.generation
    const startedAt = this.options.now()
    void this.client
      .chatJson(job.prompt.system, job.prompt.user)
      .catch((): ChatResult => ({ ok: false, reason: 'the call failed unexpectedly', attempts: 1 }))
      .then((result) => {
        job.record.ms = Math.round(this.options.now() - startedAt)
        job.record.attempts = result.attempts
        this.running = false
        if (generation !== this.generation) {
          job.record.note = 'ignored: no longer needed'
          this.log(job.record)
        } else if (result.ok) {
          this.failures = 0
          job.record.ok = true
          job.record.note = 'answered'
          job.record.answer = JSON.stringify(result.value).slice(0, MAX_ANSWER_LOGGED)
          this.log(job.record)
          this.answers.push({ job, value: result.value, generation })
        } else {
          job.record.note = result.reason
          this.log(job.record)
          this.giveUp(job)
          this.failures++
          if (this.failures >= this.options.maxFailures) {
            this.goDown(
              `Ollama is not answering well (${result.reason}). Villagers are using their rules.`,
            )
          }
        }
        this.pump()
      })
  }

  private wake(): void {
    if (this.running || this.queue.length > 0) return
    const waiting = this.waiters
    this.waiters = []
    for (const resolve of waiting) resolve()
  }

  private applyAnswers(world: WorldState): void {
    const arrived = this.answers
    this.answers = []
    const today = clockAt(world.tick).day
    for (const answer of arrived) {
      const { job, value, generation } = answer
      if (generation !== this.generation) continue
      // A plan for tomorrow waits until tomorrow begins, then takes effect from the first hour.
      if (job.kind === 'plan' && today < job.day) {
        this.answers.push(answer)
        continue
      }
      const outcome = this.applyOne(world, job, value, today)
      job.record.applied = outcome.ok
      if (!outcome.ok) {
        job.record.note = outcome.reason
        this.giveUp(job)
      }
    }
  }

  private applyOne(
    world: WorldState,
    job: Job,
    value: Record<string, unknown>,
    today: number,
  ): MindResult {
    switch (job.kind) {
      case 'whisper': {
        const pending = pendingWhisper(world, job.villager)
        if (!pending || !job.whisper || whisperKey(pending) !== whisperKey(job.whisper))
          return { ok: false, reason: 'too late: already decided' }
        const decision = parseWhisper(value, job.villager, pending.text)
        return resolveWhisper(world, job.villager, decision)
      }
      case 'plan':
        // A plan belongs to one day; setPlan would stamp it with the wrong one.
        if (job.day !== today) return { ok: false, reason: 'too late: the day changed' }
        return setPlan(world, job.villager, parsePlan(value))
      case 'talk':
        if (world.tick - job.tick > TALK_STALE_HOURS)
          return { ok: false, reason: 'too late: the moment passed' }
        return recordSaid(world, job.villager, job.to, parseConversation(value).say)
      case 'reflect':
        if (today - job.day > 1) return { ok: false, reason: 'too late: the day is over' }
        // The same answer carries the prayer's words, if they prayed tonight.
        setPrayerWords(world, job.villager, value.prayer)
        return addReflection(world, job.villager, parseReflection(value), job.day)
    }
  }
}
