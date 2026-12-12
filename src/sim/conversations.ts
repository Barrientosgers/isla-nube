/**
 * The conversations feed: who is spending time with whom, newest first.
 *
 * Built from the log, like every dashboard. Villagers do not have words yet
 * (RuleBrain only picks "talk to Mei"), so each item is a templated line about
 * what happened. When AI brains write real dialogue in Phase 5, the same feed
 * will carry it.
 *
 * Two honest limits, both from log compaction (old routine entries are
 * trimmed, see engine/compact.ts): the feed is really "the recent days", and a
 * place is only shown when an `arrived` entry in the log proves it.
 */

import {
  CAST,
  PLACES,
  RESOURCE_KINDS,
  type Inventory,
  type LogEntry,
  type PlaceId,
  type VillagerId,
} from '../engine/index.ts'

export const FEED_SIZE = 40
/** Chats between the same two within this many hours are shown as one item. */
export const CHAT_MERGE_HOURS = 3

export type FeedKind = 'chat' | 'trade' | 'performance'

export interface FeedItem {
  /** Stable while the log only grows: the log position of the item's first entry. */
  id: number
  kind: FeedKind
  /** Time of the most recent entry in the item. */
  tick: number
  /** Everyone involved, so a screen can colour their names. */
  people: VillagerId[]
  text: string
  /** How many times the same pair chatted in a row (1 for other kinds). */
  count: number
}

const name = (id: VillagerId) => CAST[id].name

const goods = (inventory: Partial<Inventory>): string =>
  RESOURCE_KINDS.filter((kind) => (inventory[kind] ?? 0) > 0)
    .map((kind) => `${inventory[kind]} ${kind}`)
    .join(' and ') || 'nothing'

const names = (ids: VillagerId[]): string =>
  ids.length <= 1
    ? ids.map(name).join('')
    : `${ids.slice(0, -1).map(name).join(', ')} and ${name(ids[ids.length - 1]!)}`

const pairKey = (a: VillagerId, b: VillagerId) => [a, b].toSorted().join('+')

const at = (place: PlaceId | undefined) => (place ? ` at ${PLACES[place].name}` : '')

/** The most recent `limit` items, newest first. */
export function buildFeed(log: LogEntry[], limit = FEED_SIZE): FeedItem[] {
  const items: FeedItem[] = []
  const where = new Map<VillagerId, PlaceId>()
  const lastChat = new Map<string, FeedItem>()

  log.forEach((entry, index) => {
    switch (entry.type) {
      case 'arrived':
        where.set(entry.villager, entry.place)
        return

      case 'action': {
        if (entry.action.type !== 'talk') return
        const a = entry.villager
        const b = entry.action.with
        const key = pairKey(a, b)
        const previous = lastChat.get(key)
        if (previous && entry.tick - previous.tick <= CHAT_MERGE_HOURS) {
          previous.count++
          previous.tick = entry.tick
          previous.text = chatText(previous.people, previous.count, where.get(a))
          return
        }
        const item: FeedItem = {
          id: index,
          kind: 'chat',
          tick: entry.tick,
          people: [a, b],
          text: chatText([a, b], 1, where.get(a)),
          count: 1,
        }
        lastChat.set(key, item)
        items.push(item)
        return
      }

      case 'trade':
        items.push({
          id: index,
          kind: 'trade',
          tick: entry.tick,
          people: [entry.from, entry.to],
          text: `${name(entry.from)} gives ${goods(entry.give)} to ${name(entry.to)} for ${goods(entry.get)}.`,
          count: 1,
        })
        return

      case 'performance': {
        const who = entry.festival ? 'Festival! ' : ''
        const audience = entry.audience.length
          ? `for ${names(entry.audience)}`
          : 'to an empty crowd'
        items.push({
          id: index,
          kind: 'performance',
          tick: entry.tick,
          people: [entry.by, ...entry.audience],
          text: `${who}${name(entry.by)} performs ${audience}${at(where.get(entry.by))}.`,
          count: 1,
        })
        return
      }
    }
  })

  return items.slice(-limit).toReversed()
}

function chatText(people: VillagerId[], count: number, place: PlaceId | undefined): string {
  const [a, b] = people as [VillagerId, VillagerId]
  const times = count > 1 ? `, again and again (${count} times)` : ''
  return `${name(a)} and ${name(b)} chat${at(place)}${times}.`
}
