/** What the owner's newcomer panel shows: a pure view of the world and its log. */

import {
  CAST,
  PLACES,
  VILLAGER_IDS,
  findSource,
  isAvailable,
  type HarvestVerb,
  type LogEntry,
  type RejectReason,
  type VillagerId,
  type VisitorAction,
  type WorldState,
} from '../engine/index.ts'

const VERBS: readonly HarvestVerb[] = ['gather', 'fish', 'chop', 'mine']

/** Which kinds of work there are where the visitor stands. */
export function workHere(world: WorldState): HarvestVerb[] {
  const v = world.visitor
  return v ? VERBS.filter((verb) => findSource(v.location, verb) !== undefined) : []
}

/** Who is standing with the visitor. */
export function whoIsHere(world: WorldState): VillagerId[] {
  const v = world.visitor
  if (!v) return []
  return VILLAGER_IDS.filter(
    (id) => isAvailable(world.villagers[id]) && world.villagers[id].location === v.location,
  )
}

export function actionLabel(action: VisitorAction): string {
  switch (action.type) {
    case 'move':
      return `walk to ${PLACES[action.to].name}`
    case 'trade':
      return `trade with ${CAST[action.with].name}`
    default:
      return action.type
  }
}

const REFUSED: Partial<Record<RejectReason, string>> = {
  'already-there': 'You are already there.',
  'nothing-here': 'There is nothing to get here.',
  depleted: 'There is none left here today.',
  storm: 'Not in this storm.',
  'not-hungry': 'You are not hungry.',
  'no-food': 'You have no food, and there is none to take here.',
  'target-unavailable': 'They are no longer here.',
  insufficient: 'One of you does not have that much.',
  declined: 'They did not think it was a fair trade.',
}

function goods(offer: object): string {
  const parts = Object.entries(offer).map(([kind, amount]) => `${String(amount)} ${kind}`)
  return parts.join(', ') || 'nothing'
}

/** What came of the visitor's latest action, or null if there is nothing to tell. */
export function lastResult(log: readonly LogEntry[]): string | null {
  for (let i = log.length - 1; i >= 0; i--) {
    const entry = log[i]
    if (entry.type === 'washed-ashore') return null
    if (entry.type === 'visitor-rejected') return REFUSED[entry.reason] ?? 'That did not work.'
    if (entry.type === 'visitor-traded')
      return `${CAST[entry.with].name} agreed: you gave ${goods(entry.give)} and got ${goods(entry.get)}.`
    if (entry.type === 'visitor-collapsed') return 'You collapsed, and need a while to recover.'
    if (entry.type === 'visitor-action' && entry.gained) return `You got ${goods(entry.gained)}.`
    if (entry.type === 'visitor-action' && entry.action.type === 'eat') return 'You ate.'
    if (entry.type === 'visitor-moved') return `You reached ${PLACES[entry.place].name}.`
  }
  return null
}
