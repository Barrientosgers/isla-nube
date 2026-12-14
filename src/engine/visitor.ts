/**
 * The visitor: the island's owner, living undercover as an ordinary newcomer.
 *
 * The cast stays six. The visitor lives in one optional field of the world, so
 * everything that is about the cast (faith, goals, diaries, brains) is untouched,
 * and an island nobody has joined runs exactly as it did before. Nothing here
 * uses the random number generator, for the same reason.
 *
 * The visitor is the owner's doing, so every entry about them is marked so.
 */

import {
  eat,
  fairTrade,
  harvest,
  hasGoods,
  moveGoods,
  parseAction,
  type Action,
  type RejectReason,
} from './actions.ts'
import { CAST, VILLAGER_IDS, type VillagerId } from './cast.ts'
import { record } from './log.ts'
import { cleanText, isVillagerId, MAX_SAID } from './minds.ts'
import { changeNeeds, collapseCause, collapseBody } from './needs.ts'
import { travelHours } from './places.ts'
import { translate } from './speech.ts'
import { HOUSE_CAPACITY } from './structures.ts'
import type { Clock } from './time.ts'
import { emptyInventory, type Inventory } from './resources.ts'
import { clamp, isAvailable, type VillagerState, type WorldState } from './world.ts'

export const VISITOR_LOOKS = ['fox', 'otter', 'frog', 'mouse'] as const

export type VisitorLook = (typeof VISITOR_LOOKS)[number]

export const MAX_VISITOR_NAME = 20

/** A body like a villager's, with a chosen name instead of a place in the cast. */
export interface Visitor extends Pick<
  VillagerState,
  'location' | 'travel' | 'needs' | 'inventory' | 'collapsedHours'
> {
  name: string
  look: VisitorLook
  arrivedTick: number
  /** How much each villager suspects there is more to the newcomer, 0 to 100. */
  suspicion: Partial<Record<VillagerId, number>>
  /** When anyone last noticed something strange, or null if never. */
  noticedTick: number | null
}

export type VisitorResult = { ok: true } | { ok: false; reason: string }

/** The name as it would be used, or why it cannot be. */
export function checkVisitorName(
  raw: unknown,
): { ok: true; name: string } | { ok: false; reason: string } {
  const name = cleanText(raw, MAX_VISITOR_NAME)
  if (!name) return { ok: false, reason: 'choose a name' }
  const taken = VILLAGER_IDS.some((id) => CAST[id].name.toLowerCase() === name.toLowerCase())
  if (taken) return { ok: false, reason: 'a villager already has that name' }
  return { ok: true, name }
}

/** Wash ashore at the Old Shipwreck. */
export function arriveVisitor(world: WorldState, rawName: unknown, look: unknown): VisitorResult {
  if (world.visitor) return { ok: false, reason: 'you are already on the island' }
  const checked = checkVisitorName(rawName)
  if (!checked.ok) return checked
  if (!(VISITOR_LOOKS as readonly unknown[]).includes(look))
    return { ok: false, reason: 'no such look' }

  world.visitor = {
    name: checked.name,
    look: look as VisitorLook,
    arrivedTick: world.tick,
    suspicion: {},
    noticedTick: null,
    location: 'shipwreck',
    travel: null,
    needs: { food: 60, warmth: 60, happiness: 50, energy: 70 },
    inventory: emptyInventory(),
    collapsedHours: 0,
  }
  record(world, { type: 'washed-ashore', name: checked.name }, true)
  return { ok: true }
}

/** Sail away. What the visitor carried goes with them. */
export function leaveVisitor(world: WorldState): VisitorResult {
  if (!world.visitor) return { ok: false, reason: 'you are not on the island' }
  record(world, { type: 'sailed-away', name: world.visitor.name }, true)
  world.visitor = null
  return { ok: true }
}

/** What the visitor can do. The same shapes as a villager's actions, but fewer. */
export type VisitorAction = Extract<
  Action,
  { type: 'move' | 'gather' | 'fish' | 'chop' | 'mine' | 'eat' | 'sleep' | 'trade' }
>

const VISITOR_ACTIONS: readonly string[] = [
  'move',
  'gather',
  'fish',
  'chop',
  'mine',
  'eat',
  'sleep',
  'trade',
]

/** Whether the visitor can act this hour. */
export function isVisitorFree(world: WorldState): boolean {
  const v = world.visitor
  return v !== null && v.travel === null && v.collapsedHours === 0
}

/**
 * One hour's action by the visitor, checked like anyone's. Returns true if they
 * sleep through the hour. Called by step() before the villagers act, so whoever
 * the owner saw standing there has not walked off yet.
 */
export function resolveVisitorAction(world: WorldState, proposed: unknown): boolean {
  const v = world.visitor
  if (!v || !isVisitorFree(world)) return false
  const parsed = parseAction(proposed)
  if (!parsed || !VISITOR_ACTIONS.includes(parsed.type)) return false
  const action = parsed as VisitorAction
  const reject = (reason: RejectReason) =>
    record(world, { type: 'visitor-rejected', action, reason }, true)
  const done = (extra: { gained?: Partial<Inventory>; spent?: Partial<Inventory> } = {}) =>
    record(world, { type: 'visitor-action', action, ...extra }, true)

  switch (action.type) {
    case 'sleep':
      done()
      return true
    case 'move':
      if (action.to === v.location) reject('already-there')
      else {
        v.travel = { to: action.to, hoursLeft: travelHours(v.location, action.to) }
        done()
      }
      return false
    case 'eat': {
      const problem = eat(world, v)
      if (problem) reject(problem)
      else done({ spent: { food: 1 } })
      return false
    }
    case 'trade': {
      const other = world.villagers[action.with]
      if (!isAvailable(other) || other.location !== v.location) reject('target-unavailable')
      else if (!hasGoods(v.inventory, action.give) || !hasGoods(other.inventory, action.get))
        reject('insufficient')
      // Nobody knows the newcomer yet, so no liking sweetens the deal.
      else if (!fairTrade(other, action.give, action.get, 0)) reject('declined')
      else {
        moveGoods(v.inventory, other.inventory, action.give)
        moveGoods(other.inventory, v.inventory, action.get)
        v.needs.happiness = clamp(v.needs.happiness + 2)
        other.needs.happiness = clamp(other.needs.happiness + 2)
        record(
          world,
          { type: 'visitor-traded', with: other.id, give: action.give, get: action.get },
          true,
        )
      }
      return false
    }
    default: {
      const gained = harvest(world, v.location, action, v.inventory)
      if (typeof gained === 'string') reject(gained)
      else done({ gained })
      return false
    }
  }
}

/** In the Village, by a burning fire or in a finished house with a free bed. */
export function isVisitorSheltered(world: WorldState): boolean {
  const v = world.visitor
  if (!v || v.travel !== null || v.location !== 'village') return false
  if (world.fireLit) return true
  return world.structures.some(
    (s) => s.kind === 'house' && s.complete && s.residents.length < HOUSE_CAPACITY,
  )
}

/** The visitor's share of one hour: walking, then needs. Called by step(). */
export function passVisitorHour(world: WorldState, clock: Clock, asleep: boolean): void {
  const v = world.visitor
  if (!v) return

  if (v.travel !== null) {
    v.travel.hoursLeft -= 1
    if (v.travel.hoursLeft <= 0) {
      v.location = v.travel.to
      v.travel = null
      record(world, { type: 'visitor-moved', place: v.location }, true)
    }
  }

  const wasCollapsed = v.collapsedHours > 0
  changeNeeds(world, v.needs, clock, asleep || wasCollapsed, isVisitorSheltered(world))
  if (wasCollapsed) {
    v.collapsedHours -= 1
    if (v.collapsedHours === 0) record(world, { type: 'visitor-recovered' }, true)
    return
  }
  const cause = collapseCause(v.needs)
  if (cause === null) return
  collapseBody(v, cause)
  record(world, { type: 'visitor-collapsed', cause }, true)
}

export const MAX_VISITOR_SAID = 160

/** Whether the visitor can speak with this villager: both free, in the same place. */
export function canSpeakTo(world: WorldState, id: VillagerId): boolean {
  const v = world.visitor
  if (!v || !isVisitorFree(world)) return false
  const other = world.villagers[id]
  return isAvailable(other) && other.location === v.location
}

/** The owner says something, as their visitor, to a villager standing there. */
export function sayToVillager(world: WorldState, to: unknown, raw: unknown): VisitorResult {
  if (!isVillagerId(to) || !canSpeakTo(world, to)) return { ok: false, reason: 'they are not here' }
  const text = cleanText(raw, MAX_VISITOR_SAID)
  if (!text) return { ok: false, reason: 'nothing was said' }
  record(world, { type: 'visitor-said', to, text }, true)
  return { ok: true }
}

/** A villager's answer. Words only: this changes no feelings, needs or goods. */
export function answerVisitor(world: WorldState, from: VillagerId, raw: unknown): VisitorResult {
  if (!world.visitor) return { ok: false, reason: 'you are not on the island' }
  const text = cleanText(raw, MAX_SAID)
  if (!text) return { ok: false, reason: 'nothing was said' }
  const spoken = translate(world, from, null, text)
  record(world, { type: 'visitor-answered', villager: from, text, ...spoken }, true)
  return { ok: true }
}

export interface TalkLine {
  tick: number
  with: VillagerId
  /** True for the owner's own words. */
  mine: boolean
  text: string
  /** The same line in island words, if the language was on. */
  island?: string
}

/** What the visitor and the villagers have said to each other, oldest first. */
export function visitorTalk(world: WorldState, only?: VillagerId): TalkLine[] {
  const since = world.visitor?.arrivedTick ?? Infinity
  const lines: TalkLine[] = []
  for (const e of world.log) {
    if (e.tick < since) continue
    if (e.type === 'visitor-said')
      lines.push({ tick: e.tick, with: e.to, mine: true, text: e.text })
    else if (e.type === 'visitor-answered')
      lines.push({ tick: e.tick, with: e.villager, mine: false, text: e.text, island: e.island })
  }
  return only ? lines.filter((line) => line.with === only) : lines
}
