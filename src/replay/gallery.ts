/**
 * The list of published replays: public/replays/index.json and the files next
 * to it. Both are fetched, so both are checked before use.
 */

import { parseReplay, type ReplayResult } from './format.ts'

export interface GalleryEntry {
  /** A file name in public/replays/. */
  file: string
  title: string
  description: string
  /** How many island days it covers. */
  days: number
  /** 'rules', or the local model's name. */
  minds: string
}

/** Plain names only, so an entry can never point outside the replays folder. */
const FILE_NAME = /^[a-z0-9-]+\.json$/

export function parseGallery(input: unknown): GalleryEntry[] {
  const list = (input as { replays?: unknown } | null)?.replays
  if (!Array.isArray(list)) return []
  return list.filter(
    (e): e is GalleryEntry =>
      typeof e?.file === 'string' &&
      FILE_NAME.test(e.file) &&
      typeof e.title === 'string' &&
      typeof e.description === 'string' &&
      Number.isInteger(e.days) &&
      typeof e.minds === 'string',
  )
}

type Fetch = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>

/** `base` ends with a slash, as Vite's BASE_URL does. */
export async function loadGallery(fetch: Fetch, base: string): Promise<GalleryEntry[] | null> {
  try {
    const response = await fetch(`${base}replays/index.json`)
    return response.ok ? parseGallery(await response.json()) : null
  } catch {
    return null
  }
}

export async function loadReplay(
  fetch: Fetch,
  base: string,
  entry: GalleryEntry,
): Promise<ReplayResult> {
  try {
    const response = await fetch(`${base}replays/${entry.file}`)
    if (response.ok) return parseReplay(await response.json())
  } catch {
    // Offline, or not JSON: the same message either way.
  }
  return { ok: false, reason: 'it could not be downloaded' }
}
