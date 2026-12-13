/**
 * The angel's report: what the owner is told when they ask what is going on.
 *
 * Every line is picked by code from the world and its log, and gossip is quoted
 * word for word. The local model is only allowed to add an opening, because a
 * small model invents things. A pure function, like the other dashboards.
 */

import {
  CAST,
  VILLAGER_IDS,
  activeCommandment,
  clockAt,
  COMMANDMENTS,
  PROPHECIES,
  tickAtStartOfDay,
  type EventKind,
  type LogEntry,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'
import { byImportance, newsItems } from './news.ts'

/** How far back a report looks, in island days (today included). */
export const REPORT_DAYS = 3
const NEWS_LINES = 3
const UNUSUAL_LINES = 6
const GOSSIP_LINES = 3

export interface AngelReport {
  day: number
  news: string[]
  unusual: string[]
  gossip: string[]
}

const name = (id: VillagerId) => CAST[id].name

/** Said of an event that has not ended. */
const ONGOING: Record<EventKind, string> = {
  storm: 'A storm is raging.',
  drought: 'There is a drought.',
  'glowing-stones': 'Strange stones are glowing in the quarry.',
  stranger: 'A stranger is about.',
}

/** Things that are off right now, or went wrong lately. Most pressing first. */
function unusual(world: WorldState, recent: LogEntry[]): string[] {
  const lines: string[] = []
  for (const id of VILLAGER_IDS) {
    const v = world.villagers[id]
    if (v.collapsedHours > 0) lines.push(`${name(id)} has collapsed.`)
    else if (v.needs.food < 25) lines.push(`${name(id)} is very hungry.`)
  }
  for (const e of world.activeEvents) lines.push(ONGOING[e.kind])
  for (const id of VILLAGER_IDS)
    for (const other of VILLAGER_IDS)
      if ((world.relationships[id][other] ?? 0) < 0)
        lines.push(`${name(id)} has turned against ${name(other)}.`)
  for (const e of recent) {
    if (e.type === 'whisper-decided' && e.believed)
      lines.push(`${name(e.villager)} believed a whisper.`)
    if (e.type === 'prayer-unanswered') lines.push(`${name(e.villager)}'s prayer went unanswered.`)
    if (e.type === 'prophecy-broken')
      lines.push(`A prophecy failed: "${PROPHECIES[e.prophecy].words}"`)
    if (e.type === 'collapsed')
      lines.push(`${name(e.villager)} collapsed on day ${clockAt(e.tick).day}.`)
  }
  const waiting = world.faith.prayers.filter((p) => p.state === 'waiting')
  for (const p of waiting) lines.push(`${name(p.from)} is praying: "${p.text}"`)
  const order = activeCommandment(world)
  if (order) lines.push(`Your commandment stands: "${COMMANDMENTS[order.kind]}"`)
  return [...new Set(lines)].slice(0, UNUSUAL_LINES)
}

/** Real lines said lately, newest first, preferring ones about somebody else. */
function gossip(recent: LogEntry[]): string[] {
  const said = recent.flatMap((e) => (e.type === 'said' ? [e] : [])).toReversed()
  const aboutOthers = (e: (typeof said)[number]) =>
    VILLAGER_IDS.some((id) => id !== e.from && id !== e.to && e.text.includes(name(id)))
  return said
    .toSorted((a, b) => Number(aboutOthers(b)) - Number(aboutOthers(a)))
    .slice(0, GOSSIP_LINES)
    .map((e) => `${name(e.from)} to ${name(e.to)}: "${e.text}"`)
}

export function angelReport(world: WorldState): AngelReport {
  const { day } = clockAt(world.tick)
  const since = tickAtStartOfDay(Math.max(1, day - REPORT_DAYS + 1))
  const recent = world.log.filter((e) => e.tick >= since)
  const news = newsItems(recent)
    .toSorted(byImportance)
    .slice(0, NEWS_LINES)
    .map((item) => `Day ${item.day}: ${item.text}`)
  return { day, news, unusual: unusual(world, recent), gossip: gossip(recent) }
}

/** The one thing the model is told about a report. */
export function reportMood(report: AngelReport): 'quiet' | 'eventful' | 'troubled' {
  if (report.unusual.length > 0) return 'troubled'
  return report.news.length > 0 ? 'eventful' : 'quiet'
}

const SECTIONS = [
  ['news', 'The biggest news', 'Nothing big has happened lately.'],
  ['unusual', 'Out of the ordinary', 'All is as usual.'],
  ['gossip', 'Gossip', 'No one has said anything worth repeating.'],
] as const

/** The report as headed sections, for the screen and the email alike. */
export function reportSections(report: AngelReport): { title: string; lines: string[] }[] {
  return SECTIONS.map(([key, title, none]) => ({
    title,
    lines: report[key].length > 0 ? report[key] : [none],
  }))
}

/** The longest letter put in a mail link; some mail apps refuse longer ones. */
const MAX_LETTER = 1800

/** A `mailto:` link that opens the owner's mail app with the report filled in. */
export function reportMailLink(to: string, report: AngelReport, opening: string): string {
  const body = [
    opening,
    ...reportSections(report).map(
      (s) => `${s.title.toUpperCase()}\n${s.lines.map((l) => `- ${l}`).join('\n')}`,
    ),
  ]
    .filter(Boolean)
    .join('\n\n')
  const cut = body.length > MAX_LETTER ? `${body.slice(0, MAX_LETTER - 1)}…` : body
  const subject = `Isla Nube, day ${report.day}: the angel's report`
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(cut)}`
}
