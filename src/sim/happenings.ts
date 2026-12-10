/**
 * Turn notable log entries into short sentences for the "recent happenings"
 * ticker. Routine entries (walking, chopping, sleeping) return null.
 * The newspaper (Phase 4) will build on this.
 */

import {
  CAST,
  EVENTS,
  INVENTIONS,
  PLACES,
  type LogEntry,
  type VillagerId,
} from '../engine/index.ts'

const name = (id: VillagerId) => CAST[id].name

const list = (ids: VillagerId[]) => {
  const names = ids.map(name)
  return names.length <= 1
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export function describe(entry: LogEntry): string | null {
  switch (entry.type) {
    case 'structure-started':
      return entry.kind === 'house'
        ? `${name(entry.by)} starts building a house.`
        : `${name(entry.by)} starts building the village fire.`
    case 'structure-completed':
      return entry.kind === 'house'
        ? `A new house stands in the Village, built by ${list(entry.builders)}.`
        : `The village fire is lit for the first time.`
    case 'performance':
      return entry.festival
        ? `Festival! ${name(entry.by)} performs for ${entry.audience.length} villagers.`
        : null
    case 'summit-reached':
      return `${name(entry.villager)} reached the glowing summit of ${PLACES['pico-nube'].name}!`
    case 'invention': {
      const invention = INVENTIONS.find((i) => i.id === entry.invention)
      return `${name(entry.by)} invented the ${invention?.name ?? entry.invention}!`
    }
    case 'explosion':
      return `BOOM. One of ${name(entry.by)}'s machines exploded.`
    case 'collapsed': {
      const why = { hunger: 'hunger', cold: 'the cold', exhaustion: 'exhaustion' }[entry.cause]
      return `${name(entry.villager)} collapsed from ${why}.`
    }
    case 'event-started':
      return `${EVENTS[entry.event].name}: ${EVENTS[entry.event].description}`
    case 'fire-out':
      return 'The village fire went out. There is no wood left in the stockpile.'
    default:
      return null
  }
}
