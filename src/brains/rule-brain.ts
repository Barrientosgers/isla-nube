/**
 * RuleBrain: a "utility AI".
 *
 * Every hour it lists the actions that make sense right now, gives each a
 * score (urgent needs, personality traits, secret goal, time of day, season),
 * adds a little seeded noise so villagers aren't robots, and picks the best.
 *
 * It is free, instant and deterministic: the noise comes from a hash of
 * (seed, tick, villager), never Math.random(). It is stateless, so one shared
 * instance serves all six villagers, and save/load needs nothing extra.
 */

import {
  BUILD_COSTS,
  GATHERING_HOUR,
  CAST,
  PLACES,
  VILLAGER_IDS,
  travelHours,
  type Action,
  type Focus,
  type PlaceId,
  type ResourceKind,
  type Season,
  WHISPER_DROP,
  namedIn,
  pendingWhisper,
  resolveWhisper,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'
import type { Decision, Observation, SyncBrain } from './brain.ts'

interface Option {
  action: Action
  score: number
  thought: string
  /** Which morning focus this option serves, if any (see PLAN_BONUS). */
  focus?: Focus
}

/**
 * How much a plan nudges RuleBrain. Survival options score about 0.9 and up, so
 * a plan can change what a villager does with a free hour but never talks them
 * out of eating, sleeping or getting warm.
 */
export const PLAN_BONUS = 0.3
/** Extra bonus for talking or trading with the person named in the plan. */
export const PLAN_TARGET_BONUS = 0.2
/** How much a commandment nudges a villager who obeys it. Like a plan, needs come first. */
export const COMMAND_BONUS = 0.4
/** The hour a commanded celebration starts each day. */
const FEAST_FROM_HOUR = 15

/** The focus a resource belongs to: shells are earned to trade. */
const focusOf = (r: ResourceKind): Focus => (r === 'shells' ? 'trade' : r)

/** Stockpile levels the village aims for, by season (prudent villagers care more). */
export const STOCK_TARGETS: Record<'food' | 'wood' | 'stone', Record<Season, number>> = {
  food: { spring: 12, summer: 30, autumn: 70, winter: 12 },
  wood: { spring: 20, summer: 25, autumn: 40, winter: 25 },
  stone: { spring: 10, summer: 10, autumn: 10, winter: 5 },
}

/** Food kept in the pocket instead of deposited. */
const POCKET_FOOD = 3
/** Carry this much before heading back to the Village to deposit. */
const FULL_LOAD = 12
/** Hours before sunset when villagers start heading home. */
const EVENING = 2

/** Small deterministic noise in [0, 0.1). */
function noise(obs: Observation, k: number): number {
  let h = 2166136261 ^ obs.seed
  for (const p of [obs.clock.tick, VILLAGER_IDS.indexOf(obs.self.id), k]) {
    h = Math.imul(h ^ p, 16777619)
    h ^= h >>> 13
  }
  return ((h >>> 0) / 4294967296) * 0.1
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** Where (and how) to get each resource. */
function bestSource(obs: Observation, r: ResourceKind): { place: PlaceId; action: Action } | null {
  const candidates: { place: PlaceId; action: Action }[] =
    r === 'food'
      ? [
          { place: 'berry-fields', action: { type: 'gather', resource: 'food' } },
          { place: 'river', action: { type: 'fish' } },
          { place: 'forest', action: { type: 'gather', resource: 'food' } },
        ]
      : r === 'wood'
        ? [
            { place: 'forest', action: { type: 'chop' } },
            { place: 'shipwreck', action: { type: 'chop' } },
          ]
        : r === 'stone'
          ? [{ place: 'quarry', action: { type: 'mine' } }]
          : [{ place: 'shipwreck', action: { type: 'gather', resource: 'shells' } }]
  // Prefer where there is stock, then where it is close.
  const usable = candidates.filter((c) => (obs.stocks[c.place][r] ?? 0) >= 2)
  if (usable.length === 0) return null
  const here = usable.find((c) => c.place === obs.self.location)
  if (here) return here
  return usable.reduce((best, c) =>
    (obs.stocks[c.place][r] ?? 0) / (1 + travelHours(obs.self.location, c.place)) >
    (obs.stocks[best.place][r] ?? 0) / (1 + travelHours(obs.self.location, best.place))
      ? c
      : best,
  )
}

export function decideByRules(obs: Observation): Decision {
  const { self, clock, village } = obs
  const { needs: n, inventory: inv, cast } = self
  const t = cast.traits
  const atVillage = self.location === 'village'
  const storm = obs.events.includes('storm')
  const coldSeason = clock.season === 'autumn' || clock.season === 'winter'
  const foodAvailable = inv.food > 0 || (atVillage && village.stockpile.food > 0)
  const sunset = { spring: 20, summer: 21, autumn: 19, winter: 17 }[clock.season]
  const evening = !clock.isNight && clock.hour >= sunset - EVENING

  const options: Option[] = [{ action: { type: 'idle' }, score: 0.05, thought: 'Nothing to do.' }]
  const add = (action: Action, score: number, thought: string, focus?: Focus) =>
    options.push({ action, score, thought, focus })
  const goTo = (place: PlaceId, score: number, thought: string, focus?: Focus) => {
    if (place !== self.location) add({ type: 'move', to: place }, score, thought, focus)
  }

  // --- Survival -----------------------------------------------------------
  if (n.food < 55 && foodAvailable) {
    add({ type: 'eat' }, 0.5 + (55 - n.food) / 55, 'I am hungry.')
  }
  if (n.food < 40 && !foodAvailable) {
    const src = bestSource(obs, 'food')
    if (src && src.place === self.location && !storm) {
      add(src.action, 1.0, 'I need to find food, now.')
    } else if (src) {
      goTo(src.place, 0.9, 'I need food. Off to find some.')
    } else if (!atVillage) {
      goTo('village', 0.7, 'Nothing to eat out here. Maybe the stockpile has some.')
    }
  }
  if (clock.isNight) {
    if (atVillage || !coldSeason) {
      add({ type: 'sleep' }, n.energy < 95 ? 0.9 : 0.3, 'It is night. Time to sleep.')
    }
    if (!atVillage)
      goTo('village', coldSeason || self.hasHome ? 1.0 : 0.6, 'Heading home for the night.')
  } else if (n.energy < 20) {
    add({ type: 'sleep' }, 0.95, 'I can barely keep my eyes open.')
  }
  if (
    n.warmth < 40 &&
    !self.sheltered &&
    (village.fireLit || self.hasHome || village.fire === 'built')
  ) {
    goTo('village', 1.1, 'I am freezing. Back to the Village.')
  }

  // --- Evening: come home, share, celebrate ------------------------------
  if (evening && !atVillage) goTo('village', 0.65, 'The sun is going down. Home.')

  // --- Carrying: bring goods to the stockpile ---------------------------
  const inventor = cast.secretGoal.kind === 'change-island-life'
  const keep = (r: ResourceKind) =>
    r === 'food' ? POCKET_FOOD : r === 'shells' ? Infinity : inventor ? 3 : t.greedy > 0.8 ? 4 : 0
  const extra = (r: ResourceKind) => Math.max(0, inv[r] - keep(r))
  const load = extra('food') + extra('wood') + extra('stone')
  if (load > 0 && atVillage) {
    const r = (['food', 'wood', 'stone'] as const).reduce((a, b) => (extra(b) > extra(a) ? b : a))
    add(
      { type: 'deposit', resource: r, amount: extra(r) },
      (evening || load >= FULL_LOAD ? 0.95 : 0.5) * (0.6 + 0.4 * t.generous),
      `Putting ${r} in the village stockpile.`,
    )
  } else if (load >= FULL_LOAD) {
    goTo('village', 0.8, 'My arms are full. Taking it to the Village.')
  }

  // --- Helping hungry neighbors ------------------------------------------
  const hungry = obs.companions.filter((c) => c.food < 35)
  if (hungry.length > 0 && inv.food > 0 && t.generous > 0.4) {
    const c = hungry[0]
    add(
      { type: 'trade', with: c.id, give: { food: 1 }, get: {} },
      0.95 * t.generous,
      `${CAST[c.id].name} looks hungry. Here, take this.`,
      'trade',
    )
  }
  // Selling food for shells (Tavi's specialty).
  if (t.greedy > 0.6 && inv.food >= 2) {
    const buyer = obs.companions.find((c) => c.food < 50 && c.inventory.shells >= 2)
    if (buyer) {
      add(
        { type: 'trade', with: buyer.id, give: { food: 1 }, get: { shells: 2 } },
        0.75 * t.greedy,
        `${CAST[buyer.id].name} looks peckish. Fresh food, only two shells!`,
        'trade',
      )
    }
  }

  // --- Work (daytime, not during storms) ---------------------------------
  if (!clock.isNight && !evening && !storm && n.energy >= 20) {
    const want = (r: 'food' | 'wood' | 'stone') => {
      const houseMaterials =
        village.homeless > 0 && !village.houseInProgress
          ? r === 'wood'
            ? BUILD_COSTS.house.wood
            : r === 'stone'
              ? BUILD_COSTS.house.stone
              : 0
          : 0
      const fireMaterials = village.fire === 'none' && r === 'wood' ? 5 : 0
      // Believers also save up for what they want to build for the Creator.
      const sacred = obs.devotion.build
      const sacredMaterials =
        sacred && !obs.devotion.started && r !== 'food' ? BUILD_COSTS[sacred][r] : 0
      const target =
        STOCK_TARGETS[r][clock.season] + houseMaterials + fireMaterials + sacredMaterials
      return clamp01((target - village.stockpile[r] - inv[r]) / target)
    }
    const role: Record<ResourceKind, number> = {
      food: cast.role === 'farmer' ? 0.25 : 0,
      wood: cast.role === 'builder' ? 0.2 : 0,
      stone: cast.role === 'builder' ? 0.15 : 0,
      shells: t.greedy * 0.35,
    }
    const prudence = coldSeason ? t.prudent * 0.2 : 0
    const wants: Record<ResourceKind, number> = {
      food: want('food') + prudence,
      wood: want('wood') + prudence,
      stone: want('stone'),
      shells: 0.15 + t.greedy * 0.4,
    }
    for (const r of ['food', 'wood', 'stone', 'shells'] as const) {
      const src = bestSource(obs, r)
      if (!src) continue
      const score = 0.25 + 0.45 * wants[r] + 0.15 * t.industrious + role[r]
      if (src.place === self.location) add(src.action, score, `Collecting ${r}.`, focusOf(r))
      else
        goTo(
          src.place,
          score * 0.85 - 0.03 * travelHours(self.location, src.place),
          `Going to ${PLACES[src.place].name} for ${r}.`,
          focusOf(r),
        )
    }

    // Building in the Village.
    const builder = cast.secretGoal.kind === 'build-first-house' ? 0.3 : 0
    const canAfford = (wood: number, stone: number) =>
      village.stockpile.wood + inv.wood >= wood && village.stockpile.stone + inv.stone >= stone
    if (village.houseInProgress) {
      const score = 0.6 + 0.3 * t.industrious + builder
      if (atVillage)
        add({ type: 'build', kind: 'house' }, score, 'The house needs more work.', 'build')
      else if (t.industrious > 0.7)
        goTo('village', score * 0.8, 'Back to work on the house.', 'build')
    } else if (
      village.homeless > 0 &&
      canAfford(BUILD_COSTS.house.wood, BUILD_COSTS.house.stone) &&
      atVillage
    ) {
      add(
        { type: 'build', kind: 'house' },
        0.8 + builder,
        'We have enough to start a house!',
        'build',
      )
    }
    const holy = obs.devotion.build
    if (holy && atVillage) {
      const cost = BUILD_COSTS[holy]
      if (obs.devotion.started || canAfford(cost.wood, cost.stone))
        add({ type: 'build', kind: holy }, 0.75, `Building the ${holy}.`, 'build')
    }
    if (village.fire === 'building' && atVillage) {
      add({ type: 'build', kind: 'fire' }, 0.9, 'Finishing the village fire.', 'build')
    } else if (village.fire === 'none' && canAfford(5, 0) && atVillage) {
      add(
        { type: 'build', kind: 'fire' },
        0.5 + 0.4 * t.prudent,
        'A fire would keep us warm.',
        'build',
      )
    }

    // Luma: the summit.
    if (
      cast.secretGoal.kind === 'reach-summit' &&
      !self.reachedSummit &&
      n.energy > 40 &&
      n.food > 40
    ) {
      const score = 0.55 + 0.35 * t.curious
      if (self.location === 'pico-nube')
        add({ type: 'explore' }, score + 0.1, 'Higher. I have to see it.', 'explore')
      else if (clock.hour < 13) goTo('pico-nube', score, 'Today I climb Pico Nube.', 'explore')
    } else if (t.curious > 0.4) {
      add({ type: 'explore' }, 0.15 + 0.2 * t.curious, 'I wonder what is around here.', 'explore')
    }

    // Gizmo: inventing.
    if (cast.secretGoal.kind === 'change-island-life' && obs.inventionsLeft > 0) {
      const hasParts = inv.wood >= 1 && inv.stone >= 1
      if (hasParts && self.location === 'workshop') {
        add({ type: 'invent' }, 0.6 + 0.4 * t.curious, 'One more adjustment...', 'invent')
      } else if (hasParts) {
        goTo('workshop', 0.55, 'I have an idea! To the workshop.', 'invent')
      } else if (atVillage && village.stockpile.wood > 10 && village.stockpile.stone > 5) {
        const r = inv.wood < 1 ? 'wood' : 'stone'
        add(
          { type: 'take', resource: r, amount: 3 },
          0.5,
          `Borrowing some ${r} for my machine.`,
          'invent',
        )
      }
    }
  }

  // --- Social -----------------------------------------------------------
  const awake = obs.companions
  if (!clock.isNight && awake.length > 0) {
    // Make friends: talk to whoever I know least (ties broken by noise).
    const target = awake.reduce((a, b) => (b.liking < a.liking ? b : a))
    add(
      { type: 'talk', with: target.id },
      0.2 + 0.35 * t.sociable,
      `Chatting with ${CAST[target.id].name}.`,
      'socialize',
    )
  }
  if (cast.role === 'musician' && atVillage && obs.festivalPossible && awake.length >= 4) {
    add(
      { type: 'perform' },
      1.2 * t.sociable,
      'Everyone is here. Let the festival begin!',
      'perform',
    )
  } else if (t.sociable > 0.7 && awake.length >= 1 && !clock.isNight) {
    add({ type: 'perform' }, 0.3 * t.sociable, 'A little song for my friends.', 'perform')
  }

  // --- Today's plan (AI villagers): seek out the person it names, or take it easy ---
  const plan = obs.plan
  if (plan && !clock.isNight) {
    const person = plan.target
    if (person && (plan.focus === 'socialize' || plan.focus === 'trade')) {
      const here = awake.some((c) => c.id === person)
      const place = obs.whereabouts[person]
      if (here && plan.focus === 'socialize') {
        add(
          { type: 'talk', with: person },
          0.2 + 0.35 * t.sociable,
          `Chatting with ${CAST[person].name}, as planned.`,
          'socialize',
        )
      } else if (!here && place !== 'traveling') {
        goTo(place, 0.4, `Going to find ${CAST[person].name}.`, plan.focus)
      }
    }
    if (plan.focus === 'rest' && n.energy < 85 && !storm) {
      add({ type: 'sleep' }, 0.3, 'A quiet day. I will rest.', 'rest')
    }
  }

  // --- The gathering, for believers --------------------------------------
  const gathering =
    obs.devotion.gatheringDay &&
    obs.devotion.believer &&
    clock.hour >= GATHERING_HOUR - 3 &&
    clock.hour < GATHERING_HOUR
  if (gathering && !storm) {
    if (!atVillage) goTo('village', 0.9, 'The others gather at the church tonight.')
    else add({ type: 'idle' }, 0.7, 'Waiting for the gathering.')
  }

  // --- A commandment they obey ------------------------------------------
  // Needs come first: a hungry, freezing or worn-out villager looks after that.
  // Rest and festivals have to outweigh a day's work, so their options score high.
  const order = n.food >= 40 && n.energy >= 20 && n.warmth >= 40 ? obs.commandment : null
  if (order === 'share' && inv.food > 0) {
    // Even the food they would normally keep for themselves.
    if (atVillage)
      add({ type: 'deposit', resource: 'food', amount: inv.food }, 0.8, 'My food is for everyone.')
    const poorer = awake.find((c) => c.food < 60)
    if (poorer)
      add(
        { type: 'trade', with: poorer.id, give: { food: 1 }, get: {} },
        0.8,
        `${CAST[poorer.id].name}, have some of mine.`,
      )
  }
  if (order === 'rest' && !clock.isNight && n.energy < 95) {
    add({ type: 'sleep' }, 0.8, 'A day of rest.')
  }
  // A celebration fills the afternoons, not every working hour.
  const feasting = order === 'festival' && clock.hour >= FEAST_FROM_HOUR
  if (feasting && !clock.isNight && !storm) {
    goTo('village', 0.8, 'Everyone to the Village to celebrate.')
    if (awake.length >= 1) add({ type: 'perform' }, 0.8, 'Let us celebrate.')
  }
  const obeys = (o: Option): boolean => {
    const { action } = o
    switch (order) {
      case 'share':
        return (
          action.type === 'deposit' ||
          (action.type === 'trade' && Object.keys(action.get).length === 0)
        )
      case 'rest':
        return action.type === 'sleep'
      case 'build':
        // Building needs materials too.
        return o.focus === 'build' || o.focus === 'wood' || o.focus === 'stone'
      case 'gather':
        return o.focus === 'food' || o.focus === 'wood' || o.focus === 'stone'
      case 'festival':
        if (!feasting) return false
        return action.type === 'perform' || (action.type === 'move' && action.to === 'village')
      case null:
        return false
    }
  }

  // Pick the best, with a pinch of personality noise and the plan's nudge.
  const bonusOf = (o: Option): number => {
    if (!plan || o.focus !== plan.focus) return 0
    const who = o.action.type === 'talk' || o.action.type === 'trade' ? o.action.with : null
    return PLAN_BONUS + (plan.target !== null && who === plan.target ? PLAN_TARGET_BONUS : 0)
  }
  let best = options[0]
  let bestScore = -Infinity
  options.forEach((o, i) => {
    const s = o.score + bonusOf(o) + (obeys(o) ? COMMAND_BONUS : 0) + noise(obs, i)
    if (s > bestScore) {
      best = o
      bestScore = s
    }
  })
  const followed = plan !== null && plan.why !== '' && bonusOf(best) > 0
  const thought = followed ? `${best.thought} ${plan.why}` : best.thought
  return { action: best.action, thought: obeys(best) ? `${thought} The Creator asked.` : thought }
}

export const ruleBrain: SyncBrain = { kind: 'rule', decide: decideByRules }

/** Liking from which someone counts as a friend. */
const FRIEND = 25

// ---- Whispers: how a villager on rules decides what to make of one ----

/** Words that make a whisper sound like an accusation. A rough test, on purpose. */
const ACCUSING =
  /\b(steals?|stole|hides?|hid|lies?|lied|lying|cheats?|cheated|hates?|broke|greedy|lazy|mocks?|mocked|plots?|secretly|trust)\b/i

/**
 * Rules for a whisper. Luma doubts everything. Others believe what they hear,
 * unless it accuses a friend. Coco cannot keep a secret. No randomness, so a
 * seed still replays the same way.
 */
export function ruleWhisperDecision(world: WorldState, id: VillagerId): Record<string, unknown> {
  const whisper = pendingWhisper(world, id)
  if (!whisper) return {}
  const mentioned = namedIn(whisper.text, id)
  const named = mentioned[0] ?? null
  const accusing = ACCUSING.test(whisper.text)
  const liking = (other: VillagerId) => world.relationships[id][other] ?? 0
  const believe = id !== 'luma' && !(accusing && named !== null && liking(named) >= FRIEND)
  const tell =
    id === 'coco'
      ? VILLAGER_IDS.filter(
          (o) => o !== id && !mentioned.includes(o) && o !== whisper.from,
        ).toSorted((a, b) => liking(b) - liking(a))[0]
      : null
  return { believe, tell, about: accusing ? named : null, drop: WHISPER_DROP }
}

/** Settle every waiting whisper that no other mind is going to answer. */
export function decideWhispersByRule(
  world: WorldState,
  handledElsewhere: (id: VillagerId) => boolean = () => false,
): void {
  // Listed first, so that a whisper passed on now is weighed an hour later.
  const waiting = VILLAGER_IDS.filter((id) => pendingWhisper(world, id) && !handledElsewhere(id))
  for (const id of waiting) resolveWhisper(world, id, ruleWhisperDecision(world, id))
}
