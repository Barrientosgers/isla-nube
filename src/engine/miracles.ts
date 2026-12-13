/**
 * Miracles and faith: what the Creator (the island's owner) can do to the world,
 * and how much each villager has come to believe there is someone doing it.
 *
 * Faith is a number from 0 to 100 per villager. It only moves once the Creator
 * has acted, so an island nobody touches stays as it was. A miracle of the same
 * kind repeated within a few days impresses nobody, and long silence makes faith
 * fade. Everything here is the owner's doing and is marked so in the log.
 *
 * Villagers who believe enough also pray, for things a miracle can give. A
 * prayer that is answered lifts faith; one left waiting too long lowers it.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import type { Commandment, Obedience } from './commandments.ts'
import { endEvent, isEventActive } from './events.ts'
import { record } from './log.ts'
import { cleanText } from './minds.ts'
import { PLACES } from './places.ts'
import type { Prophecy } from './prophecies.ts'
import { noticeMiracle } from './suspicion.ts'
import { HOURS_PER_DAY } from './time.ts'
import { clamp, type WorldState } from './world.ts'

export const MIRACLE_KINDS = ['rain', 'harvest', 'calm', 'lightning'] as const

export type MiracleKind = (typeof MIRACLE_KINDS)[number]

export const PRAYER_NEEDS = ['food', 'rain', 'calm'] as const

export type PrayerNeed = (typeof PRAYER_NEEDS)[number]

/** 'passed': the storm or drought ended by itself, so there is nothing left to answer. */
export const PRAYER_STATES = ['waiting', 'answered', 'unanswered', 'passed'] as const

export interface Prayer {
  tick: number
  from: VillagerId
  need: PrayerNeed
  /** The words: a stock sentence, or the villager's own from the local model. */
  text: string
  state: (typeof PRAYER_STATES)[number]
}

export interface Faith {
  levels: Record<VillagerId, number>
  /** When the Creator last acted, or null if never. */
  lastActTick: number | null
  lastMiracle: Partial<Record<MiracleKind, number>>
  /** Oldest first. Only the newest MAX_PRAYERS are kept. */
  prayers: Prayer[]
  prophecies: Prophecy[]
  commandment: Commandment | null
  obedience: Obedience
}

/** How each miracle moves faith. Lightning is the cruel one. */
const FAITH_FROM: Record<MiracleKind, number> = {
  rain: 12,
  harvest: 8,
  calm: 12,
  lightning: -10,
}

const START_FAITH = 30
/** Luma starts doubtful and is moved only half as much. */
const SKEPTIC: VillagerId = 'luma'
const SKEPTIC_START = 10
export const SKEPTIC_MOST = 60
/** From here up, faith grows half as fast. */
export const FIRM_FAITH = 70
/** The same miracle within this many days earns no more faith. */
export const REPEAT_DAYS = 3
/** After this many days without a miracle, faith fades by one a day. */
export const SILENCE_DAYS = 4
const HARVEST_FOOD = 30
/** A blessed harvest may overfill the bushes by this much. */
const HARVEST_OVERFLOW = 20
const LIGHTNING_WOOD = 10

/** Which prayers each miracle answers. */
const ANSWERS: Record<MiracleKind, readonly PrayerNeed[]> = {
  rain: ['rain'],
  harvest: ['food'],
  calm: ['calm'],
  lightning: [],
}
/** The hour villagers pray, just before they write their diaries. */
export const PRAYER_HOUR = 20
/** Faith needed to pray at all. */
export const PRAY_FAITH = 25
/** Food level below which a believer prays for food. */
const HUNGRY = 40
/** A prayer waits this long, and the same need is not prayed for again sooner. */
export const PRAYER_DAYS = 3
export const MAX_PRAYERS = 30
export const MAX_PRAYER = 160
const ANSWERED_FAITH = 10
const UNANSWERED_FAITH = -4

const STOCK_WORDS: Record<PrayerNeed, string> = {
  food: 'Please, let there be food. I am so hungry.',
  rain: 'Please send rain before everything withers.',
  calm: 'Please, make the storm stop.',
}

export type MiracleResult = { ok: true } | { ok: false; reason: string }

export function emptyFaith(): Faith {
  const levels = {} as Record<VillagerId, number>
  for (const id of VILLAGER_IDS) levels[id] = id === SKEPTIC ? SKEPTIC_START : START_FAITH
  return {
    levels,
    lastActTick: null,
    lastMiracle: {},
    prayers: [],
    prophecies: [],
    commandment: null,
    obedience: 'free',
  }
}

/** Why this miracle would do nothing right now, or null if it can be performed. */
export function miracleProblem(world: WorldState, kind: MiracleKind): string | null {
  switch (kind) {
    case 'rain':
      return isEventActive(world, 'drought') ? null : 'there is no drought'
    case 'calm':
      return isEventActive(world, 'storm') ? null : 'there is no storm'
    case 'harvest': {
      const source = PLACES['berry-fields'].sources.find((s) => s.resource === 'food')
      const stock = world.places['berry-fields'].stock.food ?? 0
      const prayedFor = world.faith.prayers.some((p) => p.need === 'food' && p.state === 'waiting')
      return stock < (source?.max ?? 0) || prayedFor ? null : 'the berry bushes are already full'
    }
    case 'lightning':
      return world.stockpile.wood > 0 || (world.places.forest.stock.wood ?? 0) > 0
        ? null
        : 'there is nothing to burn'
  }
}

export function performMiracle(world: WorldState, kind: MiracleKind): MiracleResult {
  if (!MIRACLE_KINDS.includes(kind)) return { ok: false, reason: 'no such miracle' }
  const problem = miracleProblem(world, kind)
  if (problem) return { ok: false, reason: problem }

  record(world, { type: 'miracle', miracle: kind }, true)
  if (kind === 'rain') endEvent(world, 'drought', true)
  if (kind === 'calm') endEvent(world, 'storm', true)
  if (kind === 'harvest') bless(world)
  if (kind === 'lightning') strike(world)
  noticeMiracle(world, kind)
  moveFaith(world, kind)
  answerPrayers(world, kind)
  return { ok: true }
}

function bless(world: WorldState): void {
  const source = PLACES['berry-fields'].sources.find((s) => s.resource === 'food')
  const stock = world.places['berry-fields'].stock
  stock.food = Math.min((source?.max ?? 0) + HARVEST_OVERFLOW, (stock.food ?? 0) + HARVEST_FOOD)
}

/** Burns stored wood, or trees if none is stored. It never touches a villager. */
function strike(world: WorldState): void {
  if (world.stockpile.wood > 0) {
    world.stockpile.wood = Math.max(0, world.stockpile.wood - LIGHTNING_WOOD)
    return
  }
  const forest = world.places.forest.stock
  forest.wood = Math.max(0, (forest.wood ?? 0) - LIGHTNING_WOOD)
}

function moveFaith(world: WorldState, kind: MiracleKind): void {
  const { faith } = world
  const last = faith.lastMiracle[kind]
  const repeated = last !== undefined && world.tick - last < REPEAT_DAYS * HOURS_PER_DAY
  const change = repeated && FAITH_FROM[kind] > 0 ? 0 : FAITH_FROM[kind]
  for (const id of VILLAGER_IDS) feel(world, id, change)
  faith.lastMiracle[kind] = world.tick
  faith.lastActTick = world.tick
}

/** Once a day: faith fades if the Creator has been silent for long. */
export function fadeFaith(world: WorldState): void {
  const { faith } = world
  if (faith.lastActTick === null) return
  if (world.tick - faith.lastActTick < SILENCE_DAYS * HOURS_PER_DAY) return
  for (const id of VILLAGER_IDS) faith.levels[id] = clamp(faith.levels[id] - 1)
}

/**
 * Move one villager's faith. The skeptic is moved half as much and is never
 * fully convinced; past FIRM_FAITH everyone is harder to move further.
 */
export function feel(world: WorldState, id: VillagerId, change: number): void {
  const level = world.faith.levels[id]
  let felt = id === SKEPTIC ? change / 2 : change
  if (felt > 0 && level >= FIRM_FAITH) felt /= 2
  const most = id === SKEPTIC ? SKEPTIC_MOST : 100
  world.faith.levels[id] = clamp(level + felt, 0, most)
}

function answerPrayers(world: WorldState, kind: MiracleKind): void {
  for (const prayer of world.faith.prayers) {
    if (prayer.state !== 'waiting' || !ANSWERS[kind].includes(prayer.need)) continue
    prayer.state = 'answered'
    feel(world, prayer.from, ANSWERED_FAITH)
    record(world, { type: 'prayer-answered', villager: prayer.from, need: prayer.need }, true)
  }
}

/** What `id` would pray for now, most pressing first. */
function needsOf(world: WorldState, id: VillagerId): PrayerNeed[] {
  const needs: PrayerNeed[] = []
  if (world.villagers[id].needs.food < HUNGRY) needs.push('food')
  if (isEventActive(world, 'storm')) needs.push('calm')
  if (isEventActive(world, 'drought')) needs.push('rain')
  return needs
}

/** Whether the weather a prayer was about is over. Costs no faith. */
function weatherPassed(world: WorldState, need: PrayerNeed): boolean {
  if (need === 'calm') return !isEventActive(world, 'storm')
  if (need === 'rain') return !isEventActive(world, 'drought')
  return false
}

/**
 * Once an evening: prayers that waited too long lapse, and believers in need
 * pray. Nobody prays on an island where the Creator has never acted.
 */
export function offerPrayers(world: WorldState): void {
  const { faith } = world
  if (faith.lastActTick === null) return
  const since = world.tick - PRAYER_DAYS * HOURS_PER_DAY

  for (const prayer of faith.prayers) {
    if (prayer.state === 'waiting' && weatherPassed(world, prayer.need)) prayer.state = 'passed'
    if (prayer.state !== 'waiting' || prayer.tick > since) continue
    prayer.state = 'unanswered'
    feel(world, prayer.from, UNANSWERED_FAITH)
    record(world, { type: 'prayer-unanswered', villager: prayer.from, need: prayer.need }, true)
  }

  for (const id of VILLAGER_IDS) {
    const mine = faith.prayers.filter((p) => p.from === id)
    if (faith.levels[id] < PRAY_FAITH || mine.some((p) => p.state === 'waiting')) continue
    const need = needsOf(world, id).find((n) => !mine.some((p) => p.need === n && p.tick > since))
    if (!need) continue
    const text = STOCK_WORDS[need]
    faith.prayers.push({ tick: world.tick, from: id, need, text, state: 'waiting' })
    record(world, { type: 'prayed', villager: id, need }, true)
  }
  if (faith.prayers.length > MAX_PRAYERS)
    faith.prayers.splice(0, faith.prayers.length - MAX_PRAYERS)
}

/** The prayer `id` made within the last day and is still waiting on, or null. */
export function freshPrayer(world: WorldState, id: VillagerId): Prayer | null {
  const since = world.tick - HOURS_PER_DAY
  const found = world.faith.prayers.find(
    (p) => p.from === id && p.state === 'waiting' && p.tick > since,
  )
  return found ?? null
}

/** Give a fresh prayer the villager's own words. They change nothing but the words. */
export function setPrayerWords(world: WorldState, id: VillagerId, raw: unknown): MiracleResult {
  const prayer = freshPrayer(world, id)
  if (!prayer) return { ok: false, reason: 'no prayer is waiting for words' }
  const text = cleanText(raw, MAX_PRAYER)
  if (!text) return { ok: false, reason: 'nothing was prayed' }
  prayer.text = text
  return { ok: true }
}
