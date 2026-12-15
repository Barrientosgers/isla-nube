/**
 * Experiments: the same seeds run with and without one change, rules only.
 *
 * Rules are deterministic, so anyone who runs these gets the same numbers. A
 * change also shifts which random numbers come next, so compare totals over
 * many seeds rather than one island with its twin.
 */

import { fastForward } from '../brains/runner.ts'
import {
  clockAt,
  createWorld,
  endEvent,
  HOURS_PER_DAY,
  miracleProblem,
  performMiracle,
  readings,
  setLanguage,
  triggerEvent,
  VILLAGER_IDS,
  type MiracleKind,
  type WorldState,
} from '../engine/index.ts'

/** Run one island to the end of day `days`, calling `each` as every new day begins. */
export function runIsland(
  seed: number,
  days: number,
  each?: (world: WorldState, day: number) => void,
  prepare?: (world: WorldState) => void,
): WorldState {
  const world = createWorld(seed)
  prepare?.(world)
  let day = clockAt(world.tick).day
  while (world.tick < days * HOURS_PER_DAY) {
    fastForward(world, 1)
    const today = clockAt(world.tick).day
    if (today !== day && today <= days) each?.(world, (day = today))
  }
  return world
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
const share = <T>(values: T[], test: (value: T) => boolean) => values.filter(test).length

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

const dayOf = (tick: number) => clockAt(tick).day
const collapses = (world: WorldState) => world.log.filter((e) => e.type === 'collapsed')
const built = (world: WorldState, kind: string) =>
  world.structures.filter((s) => s.kind === kind && s.complete).length

/** What an island gets done in one year, left alone. */
export function yearAlone(seeds: number[]) {
  const worlds = seeds.map((seed) => runIsland(seed, 28))
  const summitDays = worlds.flatMap((w) => {
    const first = w.log.find((e) => e.type === 'summit-reached')
    return first ? [dayOf(first.tick)] : []
  })
  return {
    islands: seeds.length,
    threeHouses: share(worlds, (w) => built(w, 'house') >= 3),
    summit: summitDays.length,
    summitDay: median(summitDays),
    invented: share(worlds, (w) => w.milestones.inventions.length > 0),
    anyCollapse: share(worlds, (w) => collapses(w).length > 0),
    trades: median(worlds.map((w) => w.log.filter((e) => e.type === 'trade').length))!,
    /** Pairs where one ends the year disliking the other. */
    dislikes: worlds.reduce(
      (sum, w) =>
        sum +
        VILLAGER_IDS.flatMap((id) => Object.values(w.relationships[id])).filter((v) => v < 0)
          .length,
      0,
    ),
  }
}

/** A five-day drought from day 8, the first day of summer, against the same seeds without. */
export function drought(seeds: number[]) {
  const measure = (force: boolean) => {
    const food: number[] = []
    const worlds = seeds.map((seed) => {
      let total = 0
      let count = 0
      const world = runIsland(seed, 28, (w, day) => {
        if (force && day === 8) {
          endEvent(w, 'drought')
          triggerEvent(w, 'drought', 5)
        }
        // Food in the bellies, in the days during and just after.
        if (day > 8 && day <= 15) {
          total += mean(VILLAGER_IDS.map((id) => w.villagers[id].needs.food))
          count++
        }
      })
      food.push(total / count)
      return world
    })
    const hungry = worlds.map(
      (w) => collapses(w).filter((e) => e.type === 'collapsed' && e.cause === 'hunger').length,
    )
    return {
      food: mean(food),
      hungerCollapses: hungry.reduce((a, b) => a + b, 0),
      islandsWithHunger: share(hungry, (n) => n > 0),
      threeHouses: share(worlds, (w) => built(w, 'house') >= 3),
    }
  }
  return { islands: seeds.length, calm: measure(false), dry: measure(true) }
}

export type Creator = 'silent' | 'kind' | 'cruel'

/** What the Creator does every fourth day: nothing, whatever helps, or lightning. */
function act(world: WorldState, creator: Creator): void {
  if (creator === 'silent') return
  const options: MiracleKind[] = creator === 'cruel' ? ['lightning'] : ['calm', 'rain', 'harvest']
  const kind = options.find((k) => miracleProblem(world, k) === null)
  if (kind) performMiracle(world, kind)
}

/** Eight weeks under three kinds of Creator. */
export function faith(seeds: number[]) {
  const measure = (creator: Creator) => {
    const worlds = seeds.map((seed) =>
      runIsland(seed, 56, (w, day) => {
        if (day % 4 === 0) act(w, creator)
      }),
    )
    const believers = (w: WorldState) =>
      VILLAGER_IDS.filter((id) => id !== 'luma').map((id) => w.faith.levels[id])
    return {
      creator,
      faith: mean(worlds.map((w) => mean(believers(w)))),
      luma: mean(worlds.map((w) => w.faith.levels.luma)),
      shrine: share(worlds, (w) => built(w, 'shrine') > 0),
      church: share(worlds, (w) => built(w, 'church') > 0),
      threeHouses: share(worlds, (w) => built(w, 'house') >= 3),
    }
  }
  return { islands: seeds.length, rows: (['silent', 'kind', 'cruel'] as const).map(measure) }
}

/** How well the Translator has done, checked against the dictionary it never sees. */
function score(world: WorldState) {
  const meaning = new Map(
    Object.entries(world.language.words).flatMap(([concept, word]) =>
      word.forms.map((form): [string, string] => [form, concept]),
    ),
  )
  const heard = readings(world.translator)
  const guessed = heard.filter((r) => r.meaning !== null)
  return {
    words: heard.length,
    guessed: guessed.length,
    right: guessed.filter((r) => meaning.get(r.word) === r.meaning).length,
  }
}

export function translator(seeds: number[]) {
  const after = (days: number) => {
    const scores = seeds.map((seed) =>
      score(runIsland(seed, days, undefined, (w) => setLanguage(w, true))),
    )
    const sum = (key: 'words' | 'guessed' | 'right') => scores.reduce((a, s) => a + s[key], 0)
    return { days, words: sum('words'), guessed: sum('guessed'), right: sum('right') }
  }
  return { islands: seeds.length, rows: [after(7), after(28)] }
}
