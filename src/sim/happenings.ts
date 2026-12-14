/**
 * Turn notable log entries into short sentences for the "recent happenings"
 * ticker. Routine entries (walking, chopping, sleeping) return null.
 * The newspaper (Phase 4) will build on this.
 */

import {
  CAST,
  COMMANDMENTS,
  EVENTS,
  INVENTIONS,
  PLACES,
  PROPHECIES,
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

const BUILDING = {
  house: 'a house',
  fire: 'the village fire',
  shrine: 'a shrine',
  church: 'a church',
}

const PRAYED_FOR = { food: 'food', rain: 'rain', calm: 'the storm to stop' }

export function describe(entry: LogEntry): string | null {
  switch (entry.type) {
    case 'structure-started':
      return `${name(entry.by)} starts building ${BUILDING[entry.kind]}.`
    case 'structure-completed':
      if (entry.kind === 'house')
        return `A new house stands in the Village, built by ${list(entry.builders)}.`
      if (entry.kind === 'fire') return `The village fire is lit for the first time.`
      return `The ${entry.kind} stands, built by ${list(entry.builders)}.`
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
    case 'miracle':
      return {
        rain: 'A miracle: rain falls on the parched island.',
        harvest: 'A miracle: the berry bushes are suddenly heavy with fruit.',
        calm: 'A miracle: the storm stops all at once.',
        lightning: 'Lightning strikes out of nowhere, and wood burns.',
      }[entry.miracle]
    case 'gathering': {
      const led = entry.leader ? `, led by ${name(entry.leader)}` : ''
      return `${list(entry.attendees)} gather at the church${led}.`
    }
    case 'commanded': {
      const heeded = entry.obey.length === 0 ? 'Nobody heeds it' : `${list(entry.obey)} will obey`
      return `A commandment: “${COMMANDMENTS[entry.command]}” ${heeded}.`
    }
    case 'prophesied':
      return `A voice over the island: “${PROPHECIES[entry.prophecy].words}”`
    case 'prophecy-fulfilled':
      return `The prophecy came true: “${PROPHECIES[entry.prophecy].words}”`
    case 'prophecy-broken':
      return `The prophecy failed: “${PROPHECIES[entry.prophecy].words}”`
    case 'prayed':
      return `${name(entry.villager)} prays for ${PRAYED_FOR[entry.need]}.`
    case 'prayer-answered':
      return `${name(entry.villager)}'s prayer for ${PRAYED_FOR[entry.need]} is answered.`
    case 'prayer-unanswered':
      return `${name(entry.villager)}'s prayer for ${PRAYED_FOR[entry.need]} went unanswered.`
    case 'whisper-decided': {
      // Only in the owner's build: the public site has no whispers.
      let text = `${name(entry.villager)} ${entry.believed ? 'believes' : 'doubts'} a whisper`
      if (entry.about) text += `, and now thinks less of ${name(entry.about)}`
      if (entry.told) text += `, and tells ${name(entry.told)}`
      return `${text}.`
    }
    case 'washed-ashore':
      return `A newcomer, ${entry.name}, washes ashore at the Old Shipwreck.`
    case 'sailed-away':
      return `${entry.name} sails away from the island.`
    // Never the meaning: finding that out is the Translator's job.
    case 'word-coined':
      return `A new word is heard on the island: “${entry.word}”.`
    case 'word-changed':
      return `“${entry.from}” has worn down to “${entry.to}”.`
    case 'revealed':
      return `${entry.name} tells the island: “I am the Creator.”`
    case 'suspected':
      return entry.level === 'suspects'
        ? `${name(entry.villager)} suspects there is more to ${entry.name} than meets the eye.`
        : `${name(entry.villager)} starts to wonder about ${entry.name}.`
    case 'fire-out':
      return 'The village fire went out. There is no wood left in the stockpile.'
    default:
      return null
  }
}

/** What a villager's bubble says when they make up their mind about a whisper. */
export function whisperThought(entry: Extract<LogEntry, { type: 'whisper-decided' }>): string {
  let text = entry.believed ? 'I believe what I heard.' : 'I doubt what I heard.'
  if (entry.about) text += ` I think less of ${name(entry.about)} now.`
  if (entry.told) text += ` ${name(entry.told)} must hear this!`
  return text
}
