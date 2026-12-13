/**
 * What a villager makes of the Creator, and what they answer the newcomer when
 * no model is there to word it. Both follow the same facts: their faith, and
 * what has happened to them.
 */

import {
  CAST,
  FIRM_FAITH,
  OBEY_FAITH,
  PRAY_FAITH,
  doubtOf,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'

type Stance = 'unaware' | 'doubts' | 'unsure' | 'believes' | 'devout'

export function stanceOf(world: WorldState, id: VillagerId): Stance {
  if (world.faith.lastActTick === null) return 'unaware'
  const level = world.faith.levels[id]
  if (level >= FIRM_FAITH) return 'devout'
  if (level >= OBEY_FAITH) return 'believes'
  return level >= PRAY_FAITH ? 'unsure' : 'doubts'
}

const VIEWS: Record<Stance, string> = {
  unaware: 'You have never thought about a Creator: nothing strange has happened here.',
  doubts: 'You doubt there is any Creator.',
  unsure: 'You are not sure whether there is a Creator.',
  believes: 'You believe there is a Creator watching the island.',
  devout: 'You believe firmly in the Creator and are thankful.',
}

/** How their latest prayer went, if they ever prayed. */
function prayerStory(world: WorldState, id: VillagerId): string | null {
  const last = world.faith.prayers.findLast((p) => p.from === id && p.state !== 'passed')
  if (!last) return null
  if (last.state === 'answered') return 'Your prayer was answered.'
  if (last.state === 'unanswered') return 'Your prayer went unanswered.'
  return 'You are still waiting for an answer to your prayer.'
}

const BELIEF: Record<Stance, string> = {
  unaware: 'You do not believe them.',
  doubts: 'You do not believe them.',
  unsure: 'You are not sure you believe them.',
  believes: 'You believe them.',
  devout: 'You believe them completely.',
}

/** What everyone has been told, once the owner has revealed themselves. */
export function revealedView(world: WorldState, id: VillagerId): string | null {
  const told = world.revelation
  if (!told) return null
  return `${told.name} has told everyone that they are the Creator. ${BELIEF[stanceOf(world, id)]}`
}

/** What they have come to suspect about the newcomer, for the model. */
export function doubtView(world: WorldState, id: VillagerId): string | null {
  const name = world.visitor?.name
  const doubt = doubtOf(world, id)
  if (!name || doubt === 'none') return null
  return doubt === 'wondering'
    ? `You have noticed that strange things happen when ${name} is near.`
    : `You suspect ${name} has something to do with those strange happenings, and you may say so.`
}

/** Plain sentences for the model about where this villager stands. */
export function creatorView(world: WorldState, id: VillagerId): string {
  return [VIEWS[stanceOf(world, id)], prayerStory(world, id)].filter(Boolean).join(' ')
}

const ON_CREATOR: Record<Stance, string> = {
  unaware: 'A Creator? I have never thought about such a thing.',
  doubts: 'I would need to see it with my own eyes. Strange things happen, that is all.',
  unsure: 'I do not know. Something odd has been going on lately.',
  believes: 'I think someone watches over us. I have seen enough.',
  devout: 'The Creator looks after this island. I am sure of it.',
}

const SMALL_TALK: Record<VillagerId, string> = {
  bruno: 'Good to meet you. We could use another pair of hands for building.',
  luma: 'Where did you come from? Did you see anything out there?',
  tavi: 'A new face! Got anything worth trading?',
  mei: 'Welcome. Have you had something to eat today?',
  coco: 'A stranger from the sea! This will make a wonderful song.',
  gizmo: 'Oh, hello. Hold this for a moment... no, never mind.',
}

const ABOUT_CREATOR = /\b(creator|god|miracles?|pray(er|ers|ing)?)\b/i

/** A fixed answer, for when the model cannot give one. */
export function ruleReply(world: WorldState, id: VillagerId, text: string): string {
  if (ABOUT_CREATOR.test(text) && world.revelation)
    return ['believes', 'devout'].includes(stanceOf(world, id))
      ? 'You are asking me? You are the one who made all this.'
      : 'You say it is you. I am still making up my mind.'
  if (ABOUT_CREATOR.test(text) && doubtOf(world, id) === 'suspects')
    return 'You tell me. Strange things happen when you are near.'
  if (ABOUT_CREATOR.test(text)) return ON_CREATOR[stanceOf(world, id)]
  if (world.villagers[id].needs.food < 35) return 'I am too hungry to think. Any food to spare?'
  return SMALL_TALK[id] ?? `${CAST[id].name} nods politely.`
}
