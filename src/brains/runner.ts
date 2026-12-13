/**
 * The runner: the bridge between brains (possibly slow) and the engine (fast, pure).
 *
 * Each hour it asks every available villager's brain for a decision, then hands
 * all the actions to step(). The async version supports AI brains (Phase 5);
 * the sync version is for RuleBrain-only runs, tests and fast-forward catch-up.
 */

import {
  VILLAGER_IDS,
  isAvailable,
  step,
  type ActionMap,
  type LogEntry,
  type StepOptions,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'
import { observe, type Brain, type Decision, type SyncBrain } from './brain.ts'
import { ruleBrain } from './rule-brain.ts'
import { careForVisitor } from './visitor-rule.ts'

export type BrainMap<B extends Brain = Brain> = Record<VillagerId, B>

export interface HourResult {
  decisions: Partial<Record<VillagerId, Decision>>
  entries: LogEntry[]
}

/** Every villager on RuleBrain (the default). */
export function allRuleBrains(): BrainMap<SyncBrain> {
  const map = {} as BrainMap<SyncBrain>
  for (const id of VILLAGER_IDS) map[id] = ruleBrain
  return map
}

function ready(world: WorldState): VillagerId[] {
  return VILLAGER_IDS.filter((id) => isAvailable(world.villagers[id]))
}

function toActions(decisions: Partial<Record<VillagerId, Decision>>): ActionMap {
  const actions: ActionMap = {}
  for (const id of VILLAGER_IDS) {
    const d = decisions[id]
    if (d) actions[id] = d.action
  }
  return actions
}

/** The owner's choice for the visitor if there is one, or else simple self-care. */
function withVisitor(world: WorldState, options: StepOptions = {}): StepOptions {
  return { ...options, visitor: options.visitor ?? careForVisitor(world) }
}

/** One hour with brains that may be async (e.g. a local AI model). */
export async function runHour(
  world: WorldState,
  brains: BrainMap,
  options?: StepOptions,
): Promise<HourResult> {
  const ids = ready(world)
  // Observations are taken before anyone thinks, so all brains see the same moment.
  const observations = ids.map((id) => observe(world, id))
  const answers = await Promise.all(ids.map((id, i) => brains[id].decide(observations[i])))
  const decisions: HourResult['decisions'] = {}
  ids.forEach((id, i) => (decisions[id] = answers[i]))
  return { decisions, entries: step(world, toActions(decisions), withVisitor(world, options)) }
}

/** One hour with brains that answer immediately. */
export function runHourSync(
  world: WorldState,
  brains: BrainMap<SyncBrain> = allRuleBrains(),
  options?: StepOptions,
): HourResult {
  const decisions: HourResult['decisions'] = {}
  for (const id of ready(world)) decisions[id] = brains[id].decide(observe(world, id))
  return { decisions, entries: step(world, toActions(decisions), withVisitor(world, options)) }
}

/** Run many hours on RuleBrain: used for tests, the CLI and "while you were away". */
export function fastForward(world: WorldState, hours: number, options?: StepOptions): void {
  const brains = allRuleBrains()
  for (let i = 0; i < hours; i++) runHourSync(world, brains, options)
}
