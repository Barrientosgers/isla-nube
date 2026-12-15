/**
 * Record a replay of a fresh island, in Node, with no browser.
 *
 *   npm run record -- --seed 42 --days 28         rules only, takes seconds
 *   npm run record -- --seed 42 --days 6 --ai     with the local model, in real time (0.5x)
 *
 * Nothing here can whisper, perform miracles or join as a visitor, so there is
 * nothing of the owner's to remove from a replay. The file is written to
 * recordings/, which Git ignores: read it before publishing it anywhere.
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { gzipSync } from 'node:zlib'
import { Coprocessor } from '../src/brains/coprocessor.ts'
import { DEFAULT_OLLAMA, OllamaClient } from '../src/brains/ollama-client.ts'
import { CAST, clockAt, HOURS_PER_DAY, type LogEntry } from '../src/engine/index.ts'
import { parseReplay } from '../src/replay/format.ts'
import { Recorder } from '../src/replay/recorder.ts'
import { MAX_FRAME_MS, SimulationController } from '../src/sim/controller.ts'
import { dayLines } from '../src/sim/inspector.ts'

const USAGE = 'Usage: npm run record -- [--seed N] [--days N] [--ai] [--out FILE]'

function stop(message: string): never {
  console.error(message)
  process.exit(1)
}

/**
 * Every sentence the model wrote, for reading before a replay is published.
 * Everything else in a replay is worded by the code.
 */
function transcript(entries: readonly LogEntry[]): string {
  const lines = entries.flatMap((e) => {
    const { day, hour } = clockAt(e.tick)
    const when = `Day ${day}, ${String(hour).padStart(2, '0')}:00`
    if (e.type === 'said') return `${when}  ${CAST[e.from].name} to ${CAST[e.to].name}: ${e.text}`
    if (e.type === 'planned') return `${when}  ${CAST[e.villager].name} plans: ${e.why}`
    if (e.type === 'reflected') return `${when}  ${CAST[e.villager].name}'s diary: ${e.text}`
    return []
  })
  return `${lines.length} lines written by the model\n\n${lines.join('\n')}\n`
}

function parseArgs(argv: string[]) {
  const get = (flag: string) => {
    const i = argv.indexOf(flag)
    return i >= 0 ? argv[i + 1] : undefined
  }
  const seed = Number(get('--seed') ?? 42)
  const days = Number(get('--days') ?? 7)
  const ai = argv.includes('--ai')
  if (!Number.isInteger(seed) || seed < 0 || !Number.isInteger(days) || days < 1) stop(USAGE)
  const name = `seed-${seed}-${days}d${ai ? '-ai' : ''}`
  const out = get('--out') ?? `recordings/${name}.replay.local.json`
  return { seed, days, ai, out }
}

const { seed, days, ai, out } = parseArgs(process.argv.slice(2))
if (existsSync(out)) stop(`${out} already exists. Move it, or pass --out.`)

const controller = new SimulationController(seed)
let client: OllamaClient | null = null
let thinker: Coprocessor | null = null
if (ai) {
  client = new OllamaClient((url, init) => fetch(url, init))
  thinker = new Coprocessor(client, { summarizeDay: dayLines })
  controller.attachMinds(thinker)
  // Six villagers on the model need the slower day.
  controller.setSpeed(0.5)
  const status = await thinker.start()
  if (status.state !== 'ready') stop(status.message)
}
// Always recorded, so a viewer can choose to see it. It does not change how the island runs.
controller.setLanguage(true)

const recorder = new Recorder(controller)
let last = Date.now()
let reported = 0
// Midnight at the end of the last day.
const endTick = days * HOURS_PER_DAY
while (controller.world.tick < endTick) {
  if (ai) {
    // The model answers in real time, so the island runs at the speed it would on screen.
    await new Promise((resolve) => setTimeout(resolve, 50))
    const now = Date.now()
    controller.advance(now - last)
    last = now
    const { day } = clockAt(controller.world.tick)
    if (day > reported && day <= days) console.log(`Day ${(reported = day)} of ${days}…`)
  } else {
    controller.advance(MAX_FRAME_MS)
  }
}

// The last night's diaries may still be queued: wait for them, then run the one hour that
// applies them.
if (thinker) {
  await thinker.idle()
  controller.stepHour()
}
const replay = recorder.finish({ minds: ai ? DEFAULT_OLLAMA.model : 'rules' })
if (thinker) {
  const calls = [...thinker.calls]
  const used = calls.filter((call) => call.applied).length
  const failed = calls.filter((call) => !call.ok).length
  const refused = calls.filter((call) => call.ok && call.applied === false)
  console.log(`Model calls: ${calls.length}: ${used} used, ${failed} failed`)
  console.log(`${refused.length} refused, ${calls.length - used - failed - refused.length} unused`)
  for (const call of refused) console.log(`  ${call.kind}: ${call.note}`)
  await thinker.idle()
  await client?.unload()
  if (used === 0) stop('The model gave nothing that was used, so no replay was written.')
}

const text = JSON.stringify(replay)
const checked = parseReplay(JSON.parse(text))
if (!checked.ok) stop(`The replay failed its own check: ${checked.reason}`)

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, text, { flag: 'wx' })
// Git ignores .log files, so this stays on this computer.
const readable = out.replace(/(\.json)?$/, '.log')
writeFileSync(readable, transcript(controller.world.log))
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`
console.log(`Wrote ${out}`)
console.log(`Model text to read: ${readable}`)
console.log(`${recorder.hours} hours, ${kb(Buffer.byteLength(text))}`)
console.log(`${kb(gzipSync(text).length)} compressed, roughly what a visitor downloads`)
