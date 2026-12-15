import { describe, expect, it } from 'vitest'
import { parseReplay } from './format.ts'
import { loadGallery, loadReplay, parseGallery } from './gallery.ts'

/** Every JSON file in public/replays, as Vite reads them. */
const published = import.meta.glob('../../public/replays/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>
const file = (name: string): unknown => published[`../../public/replays/${name}`]

const entry = {
  file: 'first-week.json',
  title: 'First week',
  description: 'Seven days.',
  days: 7,
  minds: 'rules',
}

describe('gallery', () => {
  it('keeps only whole entries with a plain file name', () => {
    const bad = [
      { ...entry, file: '../secret.json' },
      { ...entry, file: 'https://example.com/a.json' },
      { file: 'a.json' },
      null,
    ]
    expect(parseGallery({ replays: [entry, ...bad] })).toEqual([entry])
    expect(parseGallery(null)).toEqual([])
    expect(parseGallery({ replays: 'no' })).toEqual([])
  })

  it('reports a list or file that cannot be fetched', async () => {
    const offline = () => Promise.reject(new Error('offline'))
    const missing = () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) })
    expect(await loadGallery(offline, '/')).toBeNull()
    expect(await loadGallery(missing, '/')).toBeNull()
    expect(await loadReplay(missing, '/', entry)).toMatchObject({ ok: false })
  })

  it('every published replay opens, and holds nothing of the owner’s', () => {
    expect(file('index.json')).toBeDefined()
    for (const entry of parseGallery(file('index.json'))) {
      expect(parseReplay(file(entry.file)), entry.file).toMatchObject({ ok: true })
    }
  })
})
