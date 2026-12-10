/**
 * Headless island runner: the same engine, in Node, with no browser.
 *
 *   npm run sim -- --seed 42 --days 28        daily report for one island
 *   npm run sim -- --seeds 1-10 --days 28     one summary line per seed
 *
 * Node 26 runs this TypeScript file directly (type stripping), so no build step
 * and no extra packages are needed.
 */

import { fastForward } from '../src/brains/runner.ts'
import {
  CAST,
  HOURS_PER_DAY,
  VILLAGER_IDS,
  allGoalProgress,
  clockAt,
  createWorld,
  type LogEntry,
  type WorldState,
} from '../src/engine/index.ts'

interface Args {
  seeds: number[]
  days: number
}

function parseArgs(argv: string[]): Args {
  const get = (flag: string) => {
    const i = argv.indexOf(flag)
    return i >= 0 ? argv[i + 1] : undefined
  }
  const days = Number(get('--days') ?? 28)
  const range = get('--seeds')
  let seeds = [Number(get('--seed') ?? 42)]
  if (range) {
    const [from, to] = range.split('-').map(Number)
    seeds = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  }
  if (!Number.isInteger(days) || days < 1 || seeds.some((s) => !Number.isInteger(s))) {
    console.error('Usage: npm run sim -- [--seed N | --seeds A-B] [--days N]')
    process.exit(1)
  }
  return { seeds, days }
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const r0 = (n: number) => Math.round(n)

function count(log: LogEntry[], pred: (e: LogEntry) => boolean) {
  return log.filter(pred).length
}

function dayLine(world: WorldState, today: LogEntry[]): string {
  const c = clockAt(world.tick - 1)
  const vs = VILLAGER_IDS.map((id) => world.villagers[id])
  const need = (k: 'food' | 'warmth' | 'happiness' | 'energy') => r0(avg(vs.map((v) => v.needs[k])))
  const s = world.stockpile
  const houses = world.structures.filter((x) => x.kind === 'house' && x.complete).length
  const fire = world.structures.some((x) => x.kind === 'fire' && x.complete) ? 'fire' : 'no fire'
  const collapses = today
    .filter((e) => e.type === 'collapsed')
    .map((e) => (e.type === 'collapsed' ? `${e.villager}(${e.cause})` : ''))
  const events = today.flatMap((e) => (e.type === 'event-started' ? [e.event] : []))
  const notes = today.flatMap((e) => {
    if (e.type === 'structure-completed') return [`${e.kind} built by ${e.builders.join('+')}`]
    if (e.type === 'summit-reached') return [`${e.villager} reached the summit!`]
    if (e.type === 'invention') return [`${e.by} invented ${e.invention}`]
    if (e.type === 'performance' && e.festival) return [`festival by ${e.by}`]
    return []
  })
  return [
    `Day ${String(c.day).padStart(3)} ${c.season.padEnd(6)}`,
    `food ${need('food')} warm ${need('warmth')} happy ${need('happiness')} energy ${need('energy')}`,
    `stock f${s.food} w${s.wood} s${s.stone}`,
    `houses ${houses} ${fire}`,
    collapses.length ? `COLLAPSED: ${collapses.join(', ')}` : '',
    [...events.map((e) => `EVENT ${e}`), ...notes].join('; '),
  ]
    .filter(Boolean)
    .join(' | ')
}

function summary(world: WorldState) {
  const log = world.log
  const collapses = log.filter((e) => e.type === 'collapsed')
  return {
    collapses: collapses.length,
    hunger: count(log, (e) => e.type === 'collapsed' && e.cause === 'hunger'),
    cold: count(log, (e) => e.type === 'collapsed' && e.cause === 'cold'),
    exhaustion: count(log, (e) => e.type === 'collapsed' && e.cause === 'exhaustion'),
    houses: world.structures.filter((s) => s.kind === 'house' && s.complete).length,
    fire: world.structures.some((s) => s.kind === 'fire' && s.complete),
    summit: world.milestones.summitReachedBy.length > 0,
    festivals: world.milestones.festivals.length,
    inventions: world.milestones.inventions.length,
    trades: count(log, (e) => e.type === 'trade'),
    events: count(log, (e) => e.type === 'event-started'),
    happiness: r0(avg(VILLAGER_IDS.map((id) => world.villagers[id].needs.happiness))),
    goals: allGoalProgress(world),
  }
}

function runOne(seed: number, days: number, verbose: boolean) {
  const world = createWorld(seed)
  let mark = world.log.length
  const hoursToMidnight = HOURS_PER_DAY - (world.tick % HOURS_PER_DAY)
  for (let d = 0; d < days; d++) {
    fastForward(world, d === 0 ? hoursToMidnight : HOURS_PER_DAY)
    if (verbose) console.log(dayLine(world, world.log.slice(mark)))
    mark = world.log.length
  }
  return summary(world)
}

const { seeds, days } = parseArgs(process.argv.slice(2))

if (seeds.length === 1) {
  console.log(`Isla Nube, seed ${seeds[0]}, ${days} days\n`)
  const s = runOne(seeds[0], days, true)
  console.log('\nSummary:', JSON.stringify({ ...s, goals: undefined }))
  console.log(
    'Secret goals:',
    VILLAGER_IDS.map((id) => `${CAST[id].name} ${s.goals[id]}%`).join(', '),
  )
} else {
  console.log(
    `seed | collapses (hunger/cold/tired) | houses fire | summit festivals inventions trades | happy`,
  )
  for (const seed of seeds) {
    const s = runOne(seed, days, false)
    console.log(
      `${String(seed).padStart(4)} | ${String(s.collapses).padStart(3)} (${s.hunger}/${s.cold}/${s.exhaustion})` +
        ` | ${s.houses} ${s.fire ? 'yes' : 'no '} | ${s.summit ? 'yes' : 'no '} ${s.festivals} ${s.inventions} ${s.trades}` +
        ` | ${s.happiness}`,
    )
  }
}
