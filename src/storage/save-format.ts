/**
 * The save file: a versioned envelope around the world state.
 *
 * A save comes from outside the program (the browser's storage, which users,
 * extensions or an older version of this app may have changed), so it is a
 * trust boundary just like a brain's action: we check its shape before the
 * engine ever sees it. `parseSave` never throws; it returns a reason instead.
 *
 * Versioning: `version` is bumped whenever this file's shape changes, and
 * MIGRATIONS[n] upgrades a version-n save to n+1. Old saves are upgraded step by
 * step; saves from a newer app are refused rather than guessed at.
 */

import {
  BUILD_COSTS,
  checkVisitorName,
  COMMAND_KINDS,
  compactLog,
  CONCEPTS,
  emptyLanguage,
  diaryDay,
  emptyFaith,
  emptyMinds,
  emptyTranslator,
  FOCUS_KINDS,
  OBEDIENCE_KINDS,
  PLACE_IDS,
  PRAYER_NEEDS,
  PRAYER_STATES,
  PROPHECY_KINDS,
  PROPHECY_STATES,
  RESOURCE_KINDS,
  VILLAGER_IDS,
  VISITOR_LOOKS,
  WORLD_VERSION,
  type WorldState,
} from '../engine/index.ts'

export const SAVE_FORMAT = 'isla-nube-save'
export const SAVE_VERSION = 6

export interface SaveSettings {
  /** Simulation speed when the island was saved (1 = one island hour per second). */
  speed: number
}

export interface SaveFile {
  format: typeof SAVE_FORMAT
  version: number
  /** Real time of the save, in ms since 1970 (used for the time-away catch-up). */
  savedAt: number
  settings: SaveSettings
  world: WorldState
}

export type ParseResult = { ok: true; save: SaveFile } | { ok: false; reason: string }

/** A save of `world` with its log compacted. Does not change `world`. */
export function createSave(world: WorldState, settings: SaveSettings, now: number): SaveFile {
  const copy = structuredClone({ ...world, log: compactLog(world) })
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    savedAt: now,
    settings: { ...settings },
    world: copy,
  }
}

/** Upgrades from version n to n + 1. */
const MIGRATIONS: Record<number, (save: Record<string, unknown>) => Record<string, unknown>> = {
  // Version 2 added minds (plans and diaries for AI villagers). Old islands had none,
  // so every villager starts with an empty mind. The world's own version moves with it.
  1: (save) => ({
    ...save,
    version: 2,
    world: isRecord(save.world) ? { ...save.world, version: 2, minds: emptyMinds() } : save.world,
  }),
  // Version 3 added whispers, and the day each diary entry is about.
  2: (save) => ({
    ...save,
    version: 3,
    world: isRecord(save.world)
      ? { ...save.world, version: 3, minds: withWhispers(save.world.minds) }
      : save.world,
  }),
  // Version 4 added faith. Nobody had acted as the Creator yet.
  3: (save) => ({
    ...save,
    version: 4,
    world: isRecord(save.world) ? { ...save.world, version: 4, faith: emptyFaith() } : save.world,
  }),
  // Version 5 added the visitor and the reveal. Nobody had joined yet.
  4: (save) => ({
    ...save,
    version: 5,
    world: isRecord(save.world)
      ? { ...save.world, version: 5, visitor: null, revelation: null }
      : save.world,
  }),
  // Version 6 added the island's language, switched off until someone turns it on.
  5: (save) => ({
    ...save,
    version: 6,
    world: isRecord(save.world)
      ? { ...save.world, version: 6, language: emptyLanguage(), translator: emptyTranslator() }
      : save.world,
  }),
}

/** Version 2 minds as version 3 ones. Anything damaged is left for the check to refuse. */
function withWhispers(minds: unknown): unknown {
  if (!isRecord(minds)) return minds
  const upgraded = Object.entries(minds).map(([id, mind]) => {
    if (!isRecord(mind)) return [id, mind]
    const memories = Array.isArray(mind.memories)
      ? mind.memories.map((m: unknown) =>
          isRecord(m) && isInt(m.tick) ? { ...m, day: diaryDay(m.tick) } : m,
        )
      : mind.memories
    return [id, { ...mind, memories, whispers: [] }]
  })
  return Object.fromEntries(upgraded)
}

export function parseSave(input: unknown): ParseResult {
  if (!isRecord(input) || input.format !== SAVE_FORMAT) return fail('not an Isla Nube save')
  if (!isInt(input.version) || input.version < 1) return fail('missing save version')
  if (input.version > SAVE_VERSION) return fail('saved by a newer version of Isla Nube')

  let save: Record<string, unknown> = input
  for (let v = input.version; v < SAVE_VERSION; v++) {
    const migrate = MIGRATIONS[v]
    if (!migrate) return fail(`no upgrade from save version ${v}`)
    save = migrate(save)
  }

  if (!isFiniteNumber(save.savedAt)) return fail('missing save time')
  if (!isRecord(save.settings) || !isFiniteNumber(save.settings.speed) || save.settings.speed <= 0)
    return fail('bad settings')
  const problem = worldProblem(save.world)
  if (problem) return fail(`bad world: ${problem}`)
  return { ok: true, save: save as unknown as SaveFile }
}

function fail(reason: string): ParseResult {
  return { ok: false, reason }
}

/**
 * What is wrong with a would-be world, or null if its shape is right.
 * Checks the structure the engine relies on (ids, numbers, arrays), not
 * every game rule: a structurally sound world can always be stepped.
 */
function worldProblem(world: unknown): string | null {
  if (!isRecord(world)) return 'not an object'
  if (world.version !== WORLD_VERSION) return `world version ${String(world.version)}`
  if (!isU32(world.seed)) return 'seed'
  if (!isInt(world.tick) || world.tick < 0) return 'tick'
  if (!Array.isArray(world.rng) || world.rng.length !== 4 || !world.rng.every(isU32)) return 'rng'
  if (!isInt(world.nextId) || world.nextId < 1) return 'nextId'
  if (typeof world.fireLit !== 'boolean') return 'fireLit'
  if (!isInventory(world.stockpile)) return 'stockpile'

  if (!isRecord(world.villagers)) return 'villagers'
  for (const id of VILLAGER_IDS) {
    const v = world.villagers[id]
    if (!isRecord(v) || v.id !== id) return `villager ${id}`
    if (!isPlace(v.location)) return `${id} location`
    if (
      v.travel !== null &&
      !(isRecord(v.travel) && isPlace(v.travel.to) && isInt(v.travel.hoursLeft))
    )
      return `${id} travel`
    if (!isRecord(v.needs)) return `${id} needs`
    for (const need of ['food', 'warmth', 'happiness', 'energy'])
      if (!isFiniteNumber(v.needs[need])) return `${id} ${need}`
    if (!isInventory(v.inventory)) return `${id} inventory`
    if (!isInt(v.collapsedHours)) return `${id} collapsedHours`
    if (v.homeId !== null && typeof v.homeId !== 'string') return `${id} homeId`
    if (
      !isRecord(v.stats) ||
      !isFiniteNumber(v.stats.climbHours) ||
      !isFiniteNumber(v.stats.bestAudience)
    )
      return `${id} stats`
  }

  if (!isRecord(world.places)) return 'places'
  for (const id of PLACE_IDS) {
    const p = world.places[id]
    if (!isRecord(p) || !isRecord(p.stock)) return `place ${id}`
    if (!Object.values(p.stock).every(isFiniteNumber)) return `place ${id} stock`
  }

  if (!isRecord(world.relationships)) return 'relationships'
  for (const id of VILLAGER_IDS) {
    const feelings = world.relationships[id]
    if (!isRecord(feelings) || !Object.values(feelings).every(isFiniteNumber))
      return `relationships of ${id}`
  }

  if (!isRecord(world.minds)) return 'minds'
  for (const id of VILLAGER_IDS) {
    const mind = world.minds[id]
    if (!isRecord(mind) || !isPlan(mind.plan)) return `mind of ${id}`
    if (!Array.isArray(mind.memories) || !mind.memories.every(isMemory)) return `diary of ${id}`
    if (!Array.isArray(mind.whispers) || !mind.whispers.every(isWhisper)) return `whispers to ${id}`
  }

  if (!isFaith(world.faith)) return 'faith'
  if (world.visitor !== null && !isVisitor(world.visitor)) return 'visitor'
  const { revelation } = world
  if (
    revelation !== null &&
    !(isRecord(revelation) && isInt(revelation.tick) && typeof revelation.name === 'string')
  )
    return 'revelation'
  if (!isLanguage(world.language)) return 'language'
  if (!isTranslator(world.translator)) return 'translator'

  if (!Array.isArray(world.structures) || !world.structures.every(isStructure)) return 'structures'
  if (!Array.isArray(world.activeEvents) || !world.activeEvents.every(isRecord)) return 'events'

  const m = world.milestones
  if (!isRecord(m)) return 'milestones'
  for (const list of ['summitReachedBy', 'inventions', 'festivals'])
    if (!Array.isArray(m[list])) return `milestones ${list}`
  if (!isInt(m.inventionProgress) || !isInt(m.noHungerStreak) || typeof m.hungryToday !== 'boolean')
    return 'milestones counters'

  if (!Array.isArray(world.log)) return 'log'
  for (const entry of world.log)
    if (!isRecord(entry) || !isInt(entry.tick) || typeof entry.type !== 'string') return 'log entry'

  return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isInt(value: unknown): value is number {
  return Number.isInteger(value)
}

function isU32(value: unknown): boolean {
  return isInt(value) && (value as number) >= 0 && (value as number) <= 0xffffffff
}

function isPlace(value: unknown): boolean {
  return (PLACE_IDS as readonly unknown[]).includes(value)
}

function isInventory(value: unknown): boolean {
  return isRecord(value) && RESOURCE_KINDS.every((kind) => isFiniteNumber(value[kind]))
}

function isStructure(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.kind === 'string' &&
    Object.hasOwn(BUILD_COSTS, value.kind) &&
    isPlace(value.place) &&
    isFiniteNumber(value.progress) &&
    typeof value.complete === 'boolean' &&
    Array.isArray(value.builders) &&
    Array.isArray(value.residents)
  )
}

function isVisitor(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.needs)) return false
  const { needs, travel } = value
  const name = checkVisitorName(value.name)
  return (
    name.ok &&
    name.name === value.name &&
    (VISITOR_LOOKS as readonly unknown[]).includes(value.look) &&
    isInt(value.arrivedTick) &&
    isPlace(value.location) &&
    (travel === null || (isRecord(travel) && isPlace(travel.to) && isInt(travel.hoursLeft))) &&
    ['food', 'warmth', 'happiness', 'energy'].every((need) => isFiniteNumber(needs[need])) &&
    isInventory(value.inventory) &&
    isInt(value.collapsedHours) &&
    isRecord(value.suspicion) &&
    Object.values(value.suspicion).every(isFiniteNumber) &&
    (value.noticedTick === null || isInt(value.noticedTick))
  )
}

function isLanguage(value: unknown): boolean {
  if (!isRecord(value) || typeof value.on !== 'boolean' || !isRecord(value.words)) return false
  return Object.entries(value.words).every(
    ([concept, word]) =>
      (CONCEPTS as readonly string[]).includes(concept) &&
      isRecord(word) &&
      Array.isArray(word.forms) &&
      word.forms.length > 0 &&
      word.forms.every((form) => typeof form === 'string' && /^[a-z]{1,12}$/.test(form)) &&
      isInt(word.uses) &&
      isInt(word.coinedTick),
  )
}

function isTranslator(value: unknown): boolean {
  const counts = (c: unknown) => isRecord(c) && Object.values(c).every(isFiniteNumber)
  if (!isRecord(value) || !isInt(value.lines) || !counts(value.seen) || !isRecord(value.words))
    return false
  return Object.values(value.words).every(
    (heard) =>
      isRecord(heard) &&
      isInt(heard.times) &&
      counts(heard.near) &&
      Array.isArray(heard.earlier) &&
      heard.earlier.every((form) => typeof form === 'string'),
  )
}

function isFaith(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.levels) || !isRecord(value.lastMiracle)) return false
  const { levels } = value
  return (
    VILLAGER_IDS.every((id) => isFiniteNumber(levels[id])) &&
    (value.lastActTick === null || isInt(value.lastActTick)) &&
    Object.values(value.lastMiracle).every(isInt) &&
    Array.isArray(value.prayers) &&
    value.prayers.every(isPrayer) &&
    Array.isArray(value.prophecies) &&
    value.prophecies.every(isProphecy) &&
    isCommandment(value.commandment) &&
    (OBEDIENCE_KINDS as readonly unknown[]).includes(value.obedience)
  )
}

function isPrayer(value: unknown): boolean {
  return (
    isRecord(value) &&
    isInt(value.tick) &&
    (VILLAGER_IDS as readonly unknown[]).includes(value.from) &&
    (PRAYER_NEEDS as readonly unknown[]).includes(value.need) &&
    (PRAYER_STATES as readonly unknown[]).includes(value.state) &&
    typeof value.text === 'string'
  )
}

function isProphecy(value: unknown): boolean {
  return (
    isRecord(value) &&
    isInt(value.tick) &&
    isInt(value.deadline) &&
    (PROPHECY_KINDS as readonly unknown[]).includes(value.kind) &&
    (PROPHECY_STATES as readonly unknown[]).includes(value.state)
  )
}

function isCommandment(value: unknown): boolean {
  if (value === null) return true
  return (
    isRecord(value) &&
    isInt(value.tick) &&
    isInt(value.until) &&
    (COMMAND_KINDS as readonly unknown[]).includes(value.kind)
  )
}

function isPlan(value: unknown): boolean {
  if (value === null) return true
  return (
    isRecord(value) &&
    isInt(value.day) &&
    (FOCUS_KINDS as readonly unknown[]).includes(value.focus) &&
    (value.target === null || (VILLAGER_IDS as readonly unknown[]).includes(value.target)) &&
    typeof value.why === 'string'
  )
}

function isMemory(value: unknown): boolean {
  return (
    isRecord(value) &&
    isInt(value.tick) &&
    isInt(value.day) &&
    value.kind === 'reflection' &&
    typeof value.text === 'string'
  )
}

function isWhisper(value: unknown): boolean {
  return (
    isRecord(value) &&
    isInt(value.tick) &&
    typeof value.text === 'string' &&
    (value.from === null || (VILLAGER_IDS as readonly unknown[]).includes(value.from)) &&
    ['pending', 'believed', 'doubted'].includes(value.stance as string)
  )
}
