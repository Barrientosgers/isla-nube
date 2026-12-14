/**
 * The thought inspector's data: everything worth knowing about one villager,
 * gathered from the world and its log into a plain object a screen can show.
 *
 * "Recently" is derived from the log: what the villager did and what happened
 * to them, and it only reaches back as far as the log does, since old routine
 * entries are trimmed from saves. Real memory is the diary (`world.minds`),
 * written by the local AI model for the villagers that use it.
 */

import {
  CAST,
  priest,
  doubtOf,
  MAX_WHISPERS,
  PLACES,
  RESOURCE_KINDS,
  VILLAGER_IDS,
  activePlan,
  clockAt,
  goalProgress,
  tickAtStartOfDay,
  type Inventory,
  type LogEntry,
  type Needs,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'
import { tierOf, type Tier } from './relationships.ts'

/** Lines shown under "Recently". */
export const RECENT_LINES = 8
/** How far back through the log to look for them. */
const LOOKBACK_ENTRIES = 400

export interface RecentLine {
  tick: number
  text: string
  /** Times in a row it happened ("Sleeps" x 8). */
  count: number
}

export interface Feeling {
  id: VillagerId
  score: number
  tier: Tier
}

export interface DiaryLine {
  tick: number
  /** The island day it is about. */
  day: number
  text: string
}

export interface VillagerView {
  id: VillagerId
  name: string
  species: string
  role: string
  personality: string
  quirks: string[]
  goal: { description: string; progress: number }
  needs: Needs
  inventory: Inventory
  /** "At Crystal River", "Walking to the Village", "Collapsed at the quarry". */
  where: string
  hasHome: boolean
  /** 0 to 100, or null on an island where the Creator has never acted. */
  faith: number | null
  /** The latest thought, even after its bubble faded. */
  thought: string | null
  recent: RecentLine[]
  newcomer: string | null
  /** Today's plan in a sentence (AI villagers only), or null. */
  plan: string | null
  /** The diary, newest first (AI villagers only; empty for the rest). */
  diary: DiaryLine[]
  /** How this villager feels about each of the others, warmest first. */
  feelings: Feeling[]
}

const name = (id: VillagerId) => CAST[id].name

const goods = (inventory: Partial<Inventory>): string =>
  RESOURCE_KINDS.filter((kind) => (inventory[kind] ?? 0) > 0)
    .map((kind) => `${inventory[kind]} ${kind}`)
    .join(' and ')

/** What this entry means for villager `id`, in a short line, or null if it is not about them. */
function lineFor(
  entry: LogEntry,
  id: VillagerId,
  newcomer = 'the newcomer',
  island = false,
): string | null {
  // While the island language is on, what they say is shown as they said it.
  const words = (e: { text: string; island?: string }) => (island && e.island) || e.text
  switch (entry.type) {
    case 'action': {
      if (entry.villager !== id) return null
      const a = entry.action
      switch (a.type) {
        case 'move':
          return `Sets off for ${PLACES[a.to].name}`
        case 'gather':
          return entry.gained ? `Gathers ${goods(entry.gained)}` : 'Gathers'
        case 'fish':
          return 'Fishes'
        case 'chop':
          return 'Chops wood'
        case 'mine':
          return 'Mines stone'
        case 'build':
          return `Works on ${{ house: 'a house', fire: 'the village fire', shrine: 'the shrine', church: 'the church' }[a.kind]}`
        case 'eat':
          return 'Eats'
        case 'sleep':
          return 'Sleeps'
        case 'talk':
          return `Chats with ${name(a.with)}`
        case 'deposit':
          return `Puts ${a.amount} ${a.resource} in the stockpile`
        case 'take':
          return `Takes ${a.amount} ${a.resource} from the stockpile`
        case 'perform':
          return 'Performs'
        case 'explore':
          return 'Explores'
        case 'invent':
          return 'Tinkers on an invention'
        default:
          return null
      }
    }
    case 'gathering':
      if (!entry.attendees.includes(id)) return null
      return entry.leader === id ? 'Leads the gathering at the church' : 'Gathers at the church'
    case 'prayed':
    case 'prayer-answered':
    case 'prayer-unanswered': {
      if (entry.villager !== id) return null
      const what = entry.need === 'calm' ? 'the storm to stop' : entry.need
      if (entry.type === 'prayed') return `Prays for ${what}`
      return entry.type === 'prayer-answered'
        ? `The prayer for ${what} is answered`
        : `The prayer for ${what} goes unanswered`
    }
    case 'visitor-said':
      return entry.to === id ? `${newcomer} says: \u201c${entry.text}\u201d` : null
    case 'visitor-answered':
      return entry.villager === id ? `Says to ${newcomer}: \u201c${words(entry)}\u201d` : null
    case 'visitor-traded':
      return entry.with === id
        ? `Gets ${goods(entry.give)} from ${newcomer} for ${goods(entry.get)}`
        : null
    case 'suspected':
      if (entry.villager !== id) return null
      return entry.level === 'suspects'
        ? `Suspects there is more to ${entry.name}`
        : `Starts to wonder about ${entry.name}`
    case 'whispered':
      return entry.to === id ? `Hears a whisper: \u201c${entry.text}\u201d` : null
    case 'whisper-decided': {
      if (entry.villager !== id) return null
      let line = entry.believed ? 'Believes the whisper' : 'Doubts the whisper'
      if (entry.about) line += `, thinks less of ${name(entry.about)}`
      return entry.told ? `${line}, tells ${name(entry.told)}` : `${line}, keeps it quiet`
    }
    case 'spoke':
      if (!island) return null
      if (entry.from === id) return `Says to ${name(entry.to)}: \u201c${entry.island}\u201d`
      return entry.to === id ? `${name(entry.from)} says: \u201c${entry.island}\u201d` : null
    case 'said':
      if (entry.from === id) return `Says to ${name(entry.to)}: \u201c${words(entry)}\u201d`
      return entry.to === id ? `${name(entry.from)} says: \u201c${words(entry)}\u201d` : null
    case 'arrived':
      return entry.villager === id ? `Arrives at ${PLACES[entry.place].name}` : null
    case 'collapsed':
      return entry.villager === id ? `Collapses from ${entry.cause}` : null
    case 'recovered':
      return entry.villager === id ? 'Gets back up' : null
    case 'found':
      return entry.villager === id ? `Finds ${entry.amount} ${entry.resource}` : null
    case 'trade':
      if (entry.from === id)
        return `Gives ${goods(entry.give)} to ${name(entry.to)} for ${goods(entry.get)}`
      if (entry.to === id)
        return `Gets ${goods(entry.give)} from ${name(entry.from)} for ${goods(entry.get)}`
      return null
    case 'performance':
      if (entry.by === id) return entry.festival ? 'Leads a festival' : 'Performs for an audience'
      return entry.audience.includes(id) ? `Listens to ${name(entry.by)} perform` : null
    case 'invention':
      return entry.by === id ? 'Finishes an invention!' : null
    case 'explosion':
      return entry.by === id ? 'A machine explodes' : null
    case 'summit-reached':
      return entry.villager === id ? 'Reaches the summit of Pico Nube!' : null
    default:
      return null
  }
}

/** The newest lines first, with identical lines in a row folded together. */
function recentLines(
  log: LogEntry[],
  id: VillagerId,
  newcomer: string | undefined,
  island: boolean,
): RecentLine[] {
  const lines: RecentLine[] = []
  for (let i = log.length - 1; i >= Math.max(0, log.length - LOOKBACK_ENTRIES); i--) {
    const entry = log[i]!
    const text = lineFor(entry, id, newcomer, island)
    if (!text) continue
    const last = lines.at(-1)
    if (last && last.text === text) last.count++
    else if (lines.length < RECENT_LINES) lines.push({ tick: entry.tick, text, count: 1 })
    else break
  }
  return lines
}

/** One whisper and what became of it, for the owner's panel. */
export interface WhisperReport {
  tick: number
  to: VillagerId
  /** Who passed it on, or null if the owner sent it. */
  from: VillagerId | null
  text: string
  /** Null while they are still making up their mind. */
  believed: boolean | null
  told: VillagerId | null
  about: VillagerId | null
}

/** Every whisper in the log, newest first. Villagers decide them oldest first. */
export function whisperReports(log: readonly LogEntry[]): WhisperReport[] {
  const reports: WhisperReport[] = []
  const waiting: Partial<Record<VillagerId, WhisperReport[]>> = {}
  const add = (tick: number, to: VillagerId, from: VillagerId | null, text: string) => {
    const report = { tick, to, from, text, believed: null, told: null, about: null }
    reports.push(report)
    const queue = (waiting[to] ??= [])
    queue.push(report)
    // The mind forgets the oldest ones beyond its limit, and so never decides them.
    if (queue.length > MAX_WHISPERS) queue.shift()
  }
  for (const entry of log) {
    if (entry.type === 'whispered') add(entry.tick, entry.to, null, entry.text)
    if (entry.type !== 'whisper-decided') continue
    const report: WhisperReport | undefined = waiting[entry.villager]?.shift()
    if (!report) continue
    Object.assign(report, { believed: entry.believed, told: entry.told, about: entry.about })
    if (entry.told) add(entry.tick, entry.told, entry.villager, report.text)
  }
  return reports.toReversed()
}

/** "Plans to socialize with Tavi: He looked lonely." */
function planSentence(world: WorldState, id: VillagerId): string | null {
  const plan = activePlan(world, id)
  if (!plan) return null
  const focus = {
    food: 'find food',
    wood: 'gather wood',
    stone: 'mine stone',
    build: 'build',
    explore: 'explore',
    invent: 'invent something',
    socialize: 'spend time with others',
    trade: 'trade',
    perform: 'perform',
    rest: 'rest',
  }[plan.focus]
  const target = plan.target ? ` (especially ${name(plan.target)})` : ''
  return `Plans to ${focus}${target}.${plan.why ? ` ${plan.why}` : ''}`
}

/**
 * Plain sentences about what `id` did today, oldest first, with repeats folded
 * ("Gathers 2 food (x4)"). The model reads these when it writes its diary.
 */
export function dayLines(world: WorldState, id: VillagerId): string[] {
  const since = tickAtStartOfDay(clockAt(world.tick).day)
  const lines: { text: string; count: number }[] = []
  for (const entry of world.log) {
    if (entry.tick < since) continue
    // Diaries are not marked as the owner's doing, so the newcomer is left out of them:
    // a public replay could not otherwise remove the mention.
    if (entry.type.startsWith('visitor-') || entry.type === 'suspected') continue
    const text = lineFor(entry, id)
    if (!text) continue
    const last = lines.at(-1)
    if (last && last.text === text) last.count++
    else lines.push({ text, count: 1 })
  }
  return lines.map((l) => (l.count > 1 ? `${l.text} (x${l.count})` : l.text))
}

function whereIs(world: WorldState, id: VillagerId): string {
  const v = world.villagers[id]
  if (v.travel) return `Walking to ${PLACES[v.travel.to].name}`
  const place = PLACES[v.location].name
  return v.collapsedHours > 0 ? `Collapsed at ${place}` : `At ${place}`
}

/** What this villager makes of the newcomer, or null if there is none. */
function aboutNewcomer(world: WorldState, id: VillagerId): string | null {
  const name = world.visitor?.name
  if (!name) return null
  if (world.revelation) return `Knows ${name} claims to be the Creator.`
  const doubt = doubtOf(world, id)
  if (doubt === 'suspects') return `Suspects there is more to ${name}.`
  return doubt === 'wondering' ? `Has started to wonder about ${name}.` : null
}

export function inspect(world: WorldState, id: VillagerId, thought: string | null): VillagerView {
  const cast = CAST[id]
  const v = world.villagers[id]
  const feelings = VILLAGER_IDS.filter((other) => other !== id)
    .map((other): Feeling => {
      const score = world.relationships[id][other] ?? 0
      return { id: other, score, tier: tierOf(score) }
    })
    .toSorted((x, y) => y.score - x.score)

  return {
    id,
    name: cast.name,
    species: cast.species,
    role: priest(world) === id ? `${cast.role} and priest` : cast.role,
    personality: cast.personality,
    quirks: [...cast.quirks],
    goal: { description: cast.secretGoal.description, progress: goalProgress(world, id) },
    needs: {
      food: Math.round(v.needs.food),
      warmth: Math.round(v.needs.warmth),
      happiness: Math.round(v.needs.happiness),
      energy: Math.round(v.needs.energy),
    },
    inventory: { ...v.inventory },
    where: whereIs(world, id),
    hasHome: v.homeId !== null,
    faith: world.faith.lastActTick === null ? null : Math.round(world.faith.levels[id]),
    thought,
    recent: recentLines(world.log, id, world.visitor?.name, world.language.on),
    newcomer: aboutNewcomer(world, id),
    plan: planSentence(world, id),
    diary: world.minds[id].memories
      .map((m) => ({ tick: m.tick, day: m.day, text: m.text }))
      .toReversed(),
    feelings,
  }
}
