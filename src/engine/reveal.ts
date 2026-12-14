/**
 * The reveal: the owner tells the island who the newcomer really is.
 *
 * It is the owner's choice alone and cannot be undone: the island remembers it
 * even if the newcomer sails away. Word spreads to all six at once, and each
 * takes it according to what they already believed. On an island where the
 * Creator has never acted, nobody has any reason to believe it.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import { OBEY_FAITH } from './commandments.ts'
import { record } from './log.ts'
import { feel, PRAY_FAITH } from './miracles.ts'
import { translate } from './speech.ts'
import { SUSPECTS } from './suspicion.ts'
import type { VisitorResult } from './visitor.ts'
import type { WorldState } from './world.ts'

export interface Revelation {
  tick: number
  /** The name the newcomer went by. */
  name: string
}

export type Reaction = 'joy' | 'awe' | 'doubt' | 'puzzled'

const FAITH_FROM_REVEAL: Record<Reaction, number> = { joy: 20, awe: 15, doubt: 5, puzzled: 0 }

const LINES: Record<VillagerId, Record<Exclude<Reaction, 'puzzled'>, string>> = {
  bruno: {
    joy: 'I knew somebody was minding the rules of this place. Thank you.',
    awe: 'You? All this time, hauling berries with the rest of us?',
    doubt: 'Show me a house that builds itself, and then we will talk.',
  },
  luma: {
    joy: 'So there was a cause after all. I have a great many questions.',
    awe: 'I looked everywhere for the answer, and it was standing next to me.',
    doubt: 'Anyone can say that. How would I know?',
  },
  tavi: {
    joy: 'The Creator! And to think I drove a hard bargain with you.',
    awe: 'Well. I hope you are not still counting that trade.',
    doubt: 'Sure you are. And I am the king of the shells.',
  },
  mei: {
    joy: 'Then it was you who kept us fed. Oh, thank you.',
    awe: 'And I asked if you had eaten today...',
    doubt: 'You looked hungry like anyone else. I cannot see it.',
  },
  coco: {
    joy: 'THE CREATOR, among us! I shall sing of this forever!',
    awe: 'What a twist! I could not have told it better myself.',
    doubt: 'A lovely story, darling, but I tell those for a living.',
  },
  gizmo: {
    joy: 'I knew the readings pointed at you! Look, look at my notes.',
    awe: 'Oh. Oh! Could you explain how you do it?',
    doubt: 'Interesting claim. I would want to run a test.',
  },
}

const PUZZLED = 'The what? I think you hit your head on the way ashore.'

function reactionOf(world: WorldState, id: VillagerId): Reaction {
  if (world.faith.lastActTick === null) return 'puzzled'
  const suspects = (world.visitor?.suspicion[id] ?? 0) >= SUSPECTS
  const faith = world.faith.levels[id]
  if (faith >= OBEY_FAITH) return 'joy'
  return suspects || faith >= PRAY_FAITH ? 'awe' : 'doubt'
}

export function revealVisitor(world: WorldState): VisitorResult {
  const v = world.visitor
  if (!v) return { ok: false, reason: 'you are not on the island' }
  if (world.revelation) return { ok: false, reason: 'they already know' }

  record(world, { type: 'revealed', name: v.name }, true)
  for (const id of VILLAGER_IDS) {
    const reaction = reactionOf(world, id)
    feel(world, id, FAITH_FROM_REVEAL[reaction])
    const text = reaction === 'puzzled' ? PUZZLED : LINES[id][reaction]
    const spoken = translate(world, id, null, text)
    record(world, { type: 'visitor-answered', villager: id, text, ...spoken }, true)
  }
  if (world.faith.lastActTick !== null) world.faith.lastActTick = world.tick
  world.revelation = { tick: world.tick, name: v.name }
  v.suspicion = {}
  return { ok: true }
}
