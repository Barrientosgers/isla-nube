/**
 * Colors: sky by time of day, land by season, and each villager's look.
 * Pure functions, so they can be tested without a canvas.
 */

import { DAYLIGHT, type Season, type VillagerId, type VisitorLook } from '../engine/index.ts'

type Rgb = [number, number, number]

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const toHex = (rgb: Rgb) =>
  '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')

/** Blend two hex colors: t = 0 gives `a`, t = 1 gives `b`. */
export function mix(a: string, b: string, t: number): string {
  const k = Math.min(1, Math.max(0, t))
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  return toHex([0, 1, 2].map((i) => ca[i] + (cb[i] - ca[i]) * k) as Rgb)
}

/** Relative brightness of a hex color, 0..1 (for tests and contrast checks). */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

/**
 * How light it is, 0 (night) to 1 (full day), at `hour` plus a fraction of
 * the hour. Dawn and dusk fade over one hour around sunrise and sunset.
 */
export function daylight(season: Season, hour: number, fraction = 0): number {
  const time = hour + fraction
  const { sunrise, sunset } = DAYLIGHT[season]
  if (time <= sunrise - 0.5 || time >= sunset + 0.5) return 0
  if (time < sunrise + 0.5) return time - (sunrise - 0.5)
  if (time > sunset - 0.5) return sunset + 0.5 - time
  return 1
}

export const NIGHT_SKY = '#0b1430'
const DUSK = '#ffb07a'
const DAY_SKY: Record<Season, string> = {
  spring: '#8fd0f0',
  summer: '#6ec3f2',
  autumn: '#a9c4d8',
  winter: '#c9d6e3',
}

export function skyColor(season: Season, hour: number, fraction = 0): string {
  return mix(NIGHT_SKY, DAY_SKY[season], daylight(season, hour, fraction))
}

/** The sky near the horizon: a warm glow at dawn and dusk. */
export function horizonColor(season: Season, hour: number, fraction = 0): string {
  const light = daylight(season, hour, fraction)
  const glow = light > 0 && light < 1 ? 1 - Math.abs(light - 0.5) * 2 : 0
  return mix(mix(skyColor(season, hour, fraction), '#ffffff', 0.25 * light), DUSK, glow * 0.8)
}

export interface LandColors {
  grass: string
  grassShade: string
  foliage: string
  cliff: string
  snow: boolean
}

export const SEASON_COLORS: Record<Season, LandColors> = {
  spring: {
    grass: '#7cc96b',
    grassShade: '#5aa955',
    foliage: '#3f8f4a',
    cliff: '#8a6a4f',
    snow: false,
  },
  summer: {
    grass: '#9bd25c',
    grassShade: '#79b448',
    foliage: '#2f7d3b',
    cliff: '#8a6a4f',
    snow: false,
  },
  autumn: {
    grass: '#c8b25a',
    grassShade: '#a88f45',
    foliage: '#d0732f',
    cliff: '#7d5e45',
    snow: false,
  },
  winter: {
    grass: '#e6eef5',
    grassShade: '#c5d3df',
    foliage: '#6d8a7f',
    cliff: '#6e5a4c',
    snow: true,
  },
}

/** Darken a color for night time (0 = unchanged, 1 = night). */
export function shade(hex: string, night: number): string {
  return mix(hex, NIGHT_SKY, night * 0.6)
}

export type EarShape = 'round' | 'tufted' | 'pointy' | 'long' | 'crest' | 'small'

export interface VillagerLook {
  body: string
  accent: string
  ears: EarShape
}

export const VILLAGER_LOOKS: Record<VillagerId, VillagerLook> = {
  bruno: { body: '#5b5f66', accent: '#f2f2f2', ears: 'round' }, // badger: grey with a white stripe
  luma: { body: '#b08a5a', accent: '#f3e2c4', ears: 'tufted' }, // owl: tawny with ear tufts
  tavi: { body: '#8d8f96', accent: '#2b2d33', ears: 'pointy' }, // raccoon: grey with a dark mask
  mei: { body: '#f1ece4', accent: '#f3b6c3', ears: 'long' }, // rabbit: cream with pink ears
  coco: { body: '#e2533f', accent: '#f6c445', ears: 'crest' }, // parrot: red with a yellow crest
  gizmo: { body: '#8a5a35', accent: '#e8c07a', ears: 'small' }, // beaver: brown with big teeth
}

/** The newcomer's looks: the same body as a villager, in other animals. */
export const NEWCOMER_LOOKS: Record<VisitorLook, VillagerLook> = {
  fox: { body: '#d9772f', accent: '#fbf3e0', ears: 'pointy' },
  otter: { body: '#6d4f3a', accent: '#d9b98c', ears: 'small' },
  frog: { body: '#5fa85a', accent: '#d8f0a8', ears: 'round' },
  mouse: { body: '#a9a4b0', accent: '#f3b6c3', ears: 'round' },
}
