/**
 * Suspicion: who has started to wonder about the newcomer.
 *
 * A villager notices when a miracle happens while the newcomer is standing with
 * them, much more if the newcomer had just spoken to them of that very thing.
 * Kept by rules alone, and it never reveals anyone: it only changes what
 * villagers think and say.
 */

import { VILLAGER_IDS, type VillagerId } from './cast.ts'
import { record } from './log.ts'
import type { MiracleKind } from './miracles.ts'
import { translate } from './speech.ts'
import { HOURS_PER_DAY } from './time.ts'
import { clamp, isAvailable, type WorldState } from './world.ts'

/** From here a villager has noticed something. */
export const WONDERING = 30
/** From here they suspect the newcomer, and say so. */
export const SUSPECTS = 60

const NOTICED = 15
/** Extra when the newcomer spoke of that need not long before. */
const SPOKE_OF_IT = 20
const SPEECH_HOURS = 6
/** Luma looks for causes, and notices faster than the others. */
const SHARP: VillagerId = 'luma'
const SHARPNESS = 1.5
const FADE_PER_DAY = 3

const SUBJECTS: Record<MiracleKind, RegExp> = {
  rain: /\b(rain|raining|drought|dry|water)\b/i,
  harvest: /\b(food|hungry|hunger|berry|berries|harvest)\b/i,
  calm: /\b(storm|wind|calm)\b/i,
  lightning: /\b(lightning|thunder|fire|burn|burning)\b/i,
}

const SAY_SO: Record<VillagerId, string> = {
  bruno: 'Things do not happen like that by themselves. Is it you?',
  luma: 'Every time something impossible happens, there you are. How do you do it?',
  tavi: 'Funny how lucky things get around you. What is your secret?',
  mei: 'Strange things happen when you are near. Are you more than you seem?',
  coco: 'Oh, I know a tale when I see one! Who ARE you, really?',
  gizmo: 'I have been taking notes. You and the weather are connected somehow.',
}

/** Called for every miracle, by whoever performs it. */
export function noticeMiracle(world: WorldState, miracle: MiracleKind): void {
  const v = world.visitor
  // Once they know, there is nothing left to suspect.
  if (!v || v.travel !== null || world.revelation) return
  for (const id of VILLAGER_IDS) {
    const other = world.villagers[id]
    if (!isAvailable(other) || other.location !== v.location) continue
    const primed = world.log.some(
      (e) =>
        e.type === 'visitor-said' &&
        e.to === id &&
        world.tick - e.tick <= SPEECH_HOURS &&
        e.tick >= v.arrivedTick &&
        SUBJECTS[miracle].test(e.text),
    )
    const gain = (NOTICED + (primed ? SPOKE_OF_IT : 0)) * (id === SHARP ? SHARPNESS : 1)
    const before = v.suspicion[id] ?? 0
    const after = clamp(before + gain)
    v.suspicion[id] = after
    v.noticedTick = world.tick
    if (before < SUSPECTS && after >= SUSPECTS) {
      record(world, { type: 'suspected', villager: id, level: 'suspects', name: v.name }, true)
      const text = SAY_SO[id]
      const spoken = translate(world, id, null, text)
      record(world, { type: 'visitor-answered', villager: id, text, ...spoken }, true)
    } else if (before < WONDERING && after >= WONDERING) {
      record(world, { type: 'suspected', villager: id, level: 'wondering', name: v.name }, true)
    }
  }
}

/** Once a day: with nothing strange for a day, doubts fade. */
export function fadeSuspicion(world: WorldState): void {
  const v = world.visitor
  if (!v || (v.noticedTick !== null && world.tick - v.noticedTick < HOURS_PER_DAY)) return
  for (const id of VILLAGER_IDS) {
    const level = v.suspicion[id]
    if (level !== undefined) v.suspicion[id] = clamp(level - FADE_PER_DAY)
  }
}

export type Doubt = 'none' | 'wondering' | 'suspects'

export function doubtOf(world: WorldState, id: VillagerId): Doubt {
  const level = world.visitor?.suspicion[id] ?? 0
  if (level >= SUSPECTS) return 'suspects'
  return level >= WONDERING ? 'wondering' : 'none'
}
