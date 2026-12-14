/**
 * The replay file: an island as it was at the start, then one frame per hour.
 *
 * A frame holds what changed, the log lines added and the new thought bubbles.
 * Playback never reruns the engine, so a later change to the rules does not
 * change an old replay (and a local model's words could not be rerun anyway).
 *
 * Replays are published, so they may only hold islands the owner never acted
 * on. `ownerTraces` is checked when recording and again when loading.
 */

import { VILLAGER_IDS, type LogEntry, type VillagerId, type WorldState } from '../engine/index.ts'
import { parseSave, SAVE_FORMAT, SAVE_VERSION } from '../storage/save-format.ts'
import { applyPatch, type Patch } from './patch.ts'

export const REPLAY_FORMAT = 'isla-nube-replay'
export const REPLAY_VERSION = 1

/** What the replay is of. Nothing here says who recorded it, or on what. */
export interface ReplayInfo {
  seed: number
  /** Who did the villagers' thinking: 'rules', or the local model's name. */
  minds: string
}

export interface ReplayThought {
  text: string
  /** Something said aloud, which stays up for its full time. */
  held?: true
}

export interface Frame {
  /** How the island changed this hour (without its log). */
  patch: Patch
  /** Log lines added this hour. */
  entries: LogEntry[]
  thoughts: Partial<Record<VillagerId, ReplayThought>>
}

export interface Replay {
  format: typeof REPLAY_FORMAT
  version: number
  info: ReplayInfo
  /** The island when recording began, with its log so far. */
  start: WorldState
  frames: Frame[]
}

export type ReplayResult = { ok: true; replay: Replay } | { ok: false; reason: string }

/** Every sign that the owner acted on this island. Empty means it can be published. */
export function ownerTraces(world: WorldState): string[] {
  const found: string[] = []
  if (world.log.some((entry) => entry.owner)) found.push('log lines marked as the owner’s')
  if (world.visitor !== null) found.push('a visitor')
  if (world.revelation !== null) found.push('a reveal')
  if (world.activeEvents.some((event) => event.owner)) found.push('an event the owner started')
  if (VILLAGER_IDS.some((id) => world.minds[id].whispers.some((w) => w.from === null)))
    found.push('a whisper')
  const { faith } = world
  if (faith.lastActTick !== null || faith.prophecies.length > 0 || faith.commandment !== null)
    found.push('acts of the Creator')
  return found
}

/** The island after `hours` frames (0 is the start), as a new object. */
export function worldAt(replay: Replay, hours: number): WorldState {
  const world = structuredClone(replay.start)
  for (const frame of replay.frames.slice(0, Math.max(0, hours))) {
    applyPatch(world, frame.patch)
    for (const entry of frame.entries) world.log.push(entry)
  }
  return world
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Why this world is not one the app could show, or null. Saves already know how to check. */
function worldProblem(world: unknown): string | null {
  const settings = { speed: 1 }
  const save = { format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: 0, settings, world }
  const result = parseSave(save)
  return result.ok ? null : result.reason
}

const isFrame = (frame: unknown): boolean =>
  isRecord(frame) &&
  isRecord(frame.patch) &&
  isRecord(frame.thoughts) &&
  Array.isArray(frame.entries) &&
  frame.entries.every((e) => isRecord(e) && Number.isInteger(e.tick) && typeof e.type === 'string')

/** Check a replay file. Never throws; returns the reason instead. */
export function parseReplay(input: unknown): ReplayResult {
  const fail = (reason: string): ReplayResult => ({ ok: false, reason })
  if (!isRecord(input) || input.format !== REPLAY_FORMAT) return fail('not an Isla Nube replay')
  if (input.version !== REPLAY_VERSION) return fail('made by a different version of Isla Nube')
  const { info, frames } = input
  if (!isRecord(info) || !Number.isInteger(info.seed) || typeof info.minds !== 'string')
    return fail('missing details')
  if (!Array.isArray(frames) || !frames.every(isFrame)) return fail('damaged frames')
  const startProblem = worldProblem(input.start)
  if (startProblem) return fail(startProblem)

  const replay = input as unknown as Replay
  let end: WorldState
  try {
    end = worldAt(replay, replay.frames.length)
  } catch {
    return fail('damaged frames')
  }
  const endProblem = worldProblem(end)
  if (endProblem) return fail(endProblem)
  const traces = ownerTraces(end)
  if (traces.length > 0) return fail(`holds ${traces.join(', ')}`)
  return { ok: true, replay }
}
