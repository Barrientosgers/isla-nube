/**
 * Records a running island into a replay, one frame after each island hour.
 *
 * It only reads the controller. Run the island one hour at a time (frames no
 * longer than MAX_FRAME_MS at 0.5x or 1x do that) so every hour gets a frame.
 */

import { VILLAGER_IDS, type WorldState } from '../engine/index.ts'
import type { SimulationController, Thought } from '../sim/controller.ts'
import { diff } from './patch.ts'
import {
  ownerTraces,
  REPLAY_FORMAT,
  REPLAY_VERSION,
  type Frame,
  type Replay,
  type ReplayInfo,
} from './format.ts'

/** The island without its log, which a replay keeps separately, or its dice. */
function visible(world: WorldState): Omit<WorldState, 'log' | 'rng'> {
  const { log: _log, rng: _rng, ...rest } = world
  return rest
}

export class Recorder {
  private readonly controller: SimulationController
  private readonly start: WorldState
  private readonly frames: Frame[] = []
  private previous: Omit<WorldState, 'log' | 'rng'>
  private logLength: number
  private tick: number
  private thoughts: Partial<Record<string, Thought>>
  private readonly unsubscribe: () => void

  /** Recording starts from the island as it is now. */
  constructor(controller: SimulationController) {
    this.controller = controller
    const { world } = controller
    this.start = structuredClone(world)
    this.previous = structuredClone(visible(world))
    this.logLength = world.log.length
    this.tick = world.tick
    this.thoughts = { ...controller.thoughts }
    this.unsubscribe = controller.onTick(() => this.capture())
  }

  get hours(): number {
    return this.frames.length
  }

  private capture(): void {
    const { world, thoughts } = this.controller
    if (world.tick === this.tick) return
    if (world.tick !== this.tick + 1) throw new Error('Recorder: more than one hour passed at once')
    this.tick = world.tick

    const now = visible(world)
    const frame: Frame = {
      patch: diff(this.previous, now) ?? {},
      entries: structuredClone(world.log.slice(this.logLength)),
      thoughts: {},
    }
    for (const id of VILLAGER_IDS) {
      const thought = thoughts[id]
      // A new object each time someone has something new to say.
      if (!thought || thought === this.thoughts[id]) continue
      frame.thoughts[id] = thought.held
        ? { text: thought.text, held: true }
        : { text: thought.text }
    }
    this.frames.push(frame)
    this.previous = structuredClone(now)
    this.logLength = world.log.length
    this.thoughts = { ...thoughts }
  }

  /** Stop recording. Throws rather than hand out a replay the owner acted on. */
  finish(info: Omit<ReplayInfo, 'seed'>): Replay {
    this.unsubscribe()
    const traces = ownerTraces(this.controller.world)
    if (traces.length > 0) throw new Error(`Not publishable: ${traces.join(', ')}`)
    return {
      format: REPLAY_FORMAT,
      version: REPLAY_VERSION,
      info: { seed: this.controller.world.seed, ...info },
      start: this.start,
      frames: this.frames,
    }
  }
}
