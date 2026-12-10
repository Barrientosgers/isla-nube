/**
 * The six original villagers. Static facts only: who they are, never what
 * they are doing (that lives in world state).
 *
 * Traits are numbers from 0 to 1 so a brain can weigh them. RuleBrain turns
 * them into action scores; an AI brain also gets the text personality.
 */

import type { PlaceId } from './places.ts'

export const VILLAGER_IDS = ['bruno', 'luma', 'tavi', 'mei', 'coco', 'gizmo'] as const

export type VillagerId = (typeof VILLAGER_IDS)[number]

export type GoalKind =
  | 'build-first-house'
  | 'reach-summit'
  | 'become-richest'
  | 'no-one-hungry'
  | 'hold-festival'
  | 'change-island-life'

export interface Traits {
  /** Enjoys steady work: building, chopping, mining. */
  industrious: number
  /** Drawn to the unknown: exploring, inventing. */
  curious: number
  /** Seeks company: talking, performing. */
  sociable: number
  /** Shares food and goods. */
  generous: number
  /** Takes risks. */
  bold: number
  /** Wants more shells. */
  greedy: number
  /** Plans ahead for winter. */
  prudent: number
}

export interface CastMember {
  id: VillagerId
  name: string
  species: string
  role: string
  personality: string
  quirks: string[]
  secretGoal: { kind: GoalKind; description: string }
  traits: Traits
  /** Where they like to spend time when nothing is urgent. */
  favoritePlace: PlaceId
}

export const CAST: Record<VillagerId, CastMember> = {
  bruno: {
    id: 'bruno',
    name: 'Bruno',
    species: 'badger',
    role: 'builder',
    personality: 'Practical and steady. Worried about winter. Loves rules and fair play.',
    quirks: ['counts planks out loud', 'grumbles when plans change'],
    secretGoal: { kind: 'build-first-house', description: 'Build the first real house.' },
    traits: {
      industrious: 0.9,
      curious: 0.2,
      sociable: 0.4,
      generous: 0.5,
      bold: 0.3,
      greedy: 0.2,
      prudent: 0.9,
    },
    favoritePlace: 'forest',
  },
  luma: {
    id: 'luma',
    name: 'Luma',
    species: 'owl',
    role: 'explorer',
    personality: 'Curious, brave and a bit reckless. A skeptic who wants proof.',
    quirks: ['stays up late', 'asks "how do you know?"'],
    secretGoal: { kind: 'reach-summit', description: 'Reach the glowing summit of Pico Nube.' },
    traits: {
      industrious: 0.4,
      curious: 0.95,
      sociable: 0.4,
      generous: 0.4,
      bold: 0.9,
      greedy: 0.2,
      prudent: 0.3,
    },
    favoritePlace: 'pico-nube',
  },
  tavi: {
    id: 'tavi',
    name: 'Tavi',
    species: 'raccoon',
    role: 'trader',
    personality: 'Charming and funny, slightly sneaky. Always looking for a deal.',
    quirks: ['polishes shells', 'rounds prices in their own favor'],
    secretGoal: { kind: 'become-richest', description: 'Become the richest on the island.' },
    traits: {
      industrious: 0.5,
      curious: 0.5,
      sociable: 0.8,
      generous: 0.2,
      bold: 0.6,
      greedy: 0.95,
      prudent: 0.5,
    },
    favoritePlace: 'shipwreck',
  },
  mei: {
    id: 'mei',
    name: 'Mei',
    species: 'rabbit',
    role: 'farmer',
    personality: 'Patient and kind. Hates waste. Notices who has not eaten.',
    quirks: ['saves every seed', 'hums while picking berries'],
    secretGoal: { kind: 'no-one-hungry', description: 'Make sure no one goes hungry.' },
    traits: {
      industrious: 0.8,
      curious: 0.3,
      sociable: 0.6,
      generous: 0.95,
      bold: 0.2,
      greedy: 0.1,
      prudent: 0.8,
    },
    favoritePlace: 'berry-fields',
  },
  coco: {
    id: 'coco',
    name: 'Coco',
    species: 'parrot',
    role: 'musician',
    personality: 'Dramatic and social. Tells stories and spreads gossip.',
    quirks: ['turns news into songs', 'never keeps a secret for long'],
    secretGoal: {
      kind: 'hold-festival',
      description: 'Create a festival everyone celebrates.',
    },
    traits: {
      industrious: 0.3,
      curious: 0.5,
      sociable: 0.95,
      generous: 0.6,
      bold: 0.6,
      greedy: 0.3,
      prudent: 0.2,
    },
    favoritePlace: 'village',
  },
  gizmo: {
    id: 'gizmo',
    name: 'Gizmo',
    species: 'beaver',
    role: 'tinkerer',
    personality: 'Inventive and easily distracted. Machines sometimes explode.',
    quirks: ['forgets to eat while working', 'names every machine'],
    secretGoal: {
      kind: 'change-island-life',
      description: 'Invent something that changes island life.',
    },
    traits: {
      industrious: 0.6,
      curious: 0.9,
      sociable: 0.3,
      generous: 0.5,
      bold: 0.7,
      greedy: 0.3,
      prudent: 0.3,
    },
    favoritePlace: 'workshop',
  },
}
