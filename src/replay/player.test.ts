import { describe, expect, it } from 'vitest'
import { createWorld, setLanguage, VILLAGER_IDS } from '../engine/index.ts'
import { fastForward } from '../brains/runner.ts'
import { BUBBLE_MS, MAX_FRAME_MS, MORNING_HOUR, SimulationController } from '../sim/controller.ts'
import { ReplayPlayer } from './player.ts'
import { Recorder } from './recorder.ts'
import type { Replay } from './format.ts'

function record(seed: number, hours: number): Replay {
  const controller = new SimulationController(seed)
  controller.setLanguage(true)
  const recorder = new Recorder(controller)
  while (recorder.hours < hours) controller.advance(MAX_FRAME_MS)
  return recorder.finish({ minds: 'rules' })
}

const replay = record(42, 96)

/** The island the live engine would have after `hours`, without its dice. */
function live(hours: number) {
  const world = createWorld(42)
  setLanguage(world, true)
  fastForward(world, hours)
  return world
}

function play(player: ReplayPlayer, frames: number): void {
  for (let i = 0; i < frames; i++) player.advance(MAX_FRAME_MS)
}

describe('ReplayPlayer', () => {
  it('plays at the chosen speed and matches the live island', () => {
    const player = new ReplayPlayer(replay)
    play(player, 40)
    expect(player.hour).toBe(10)
    expect(player.world.villagers).toEqual(live(10).villagers)
    player.setSpeed(5)
    play(player, 4)
    expect(player.hour).toBe(15)
    expect(player.getSnapshot().tick).toBe(replay.start.tick + 15)
  })

  it('jumps back and forward to the same island', () => {
    const player = new ReplayPlayer(replay)
    for (const hour of [50, 12, 13, 96, 0]) {
      player.seek(hour)
      const expected = live(hour)
      expect(player.world.villagers).toEqual(expected.villagers)
      expect(player.world.relationships).toEqual(expected.relationships)
      expect(player.world.log).toHaveLength(expected.log.length)
    }
  })

  it('shows the same ticker however an hour is reached', () => {
    const played = new ReplayPlayer(replay)
    played.setSpeed(20)
    while (played.hour < 40) played.advance(MAX_FRAME_MS)
    const jumped = new ReplayPlayer(replay)
    jumped.seek(played.hour)
    const texts = (p: ReplayPlayer) => p.getSnapshot().happenings.map((h) => h.text)
    expect(texts(jumped)).toEqual(texts(played))
  })

  it('stops at the end, and play starts over', () => {
    const player = new ReplayPlayer(replay)
    player.seek(95)
    play(player, 20)
    expect(player.hour).toBe(96)
    expect(player.getSnapshot().paused).toBe(true)
    player.togglePause()
    expect(player.hour).toBe(0)
    expect(player.getSnapshot().paused).toBe(false)
  })

  it('moves from morning to morning', () => {
    const player = new ReplayPlayer(replay)
    player.nextMorning()
    expect((player.world.tick % 24) - MORNING_HOUR).toBe(0)
    const first = player.hour
    player.nextMorning()
    expect(player.hour).toBe(first + 24)
    player.previousMorning()
    expect(player.hour).toBe(first)
    player.previousMorning()
    expect(player.hour).toBe(0)
  })

  it('shows island words only when asked, without changing the replay', () => {
    const before = JSON.stringify(replay)
    const islandLines = new Set(
      replay.frames.flatMap((f) => f.entries.flatMap((e) => (e.type === 'spoke' ? e.island : []))),
    )
    expect(islandLines.size).toBeGreaterThan(0)
    const player = new ReplayPlayer(replay)
    const shown = () => VILLAGER_IDS.map((id) => player.thoughts[id]?.text ?? '')

    let heard = 0
    for (let hour = 1; hour <= 96; hour++) {
      player.seek(hour)
      expect(shown().filter((t) => islandLines.has(t))).toEqual([])
    }
    player.setLanguage(true)
    expect(player.world.language.on).toBe(true)
    for (let hour = 1; hour <= 96; hour++) {
      player.seek(hour)
      heard += shown().filter((t) => islandLines.has(t)).length
    }
    expect(heard).toBeGreaterThan(0)
    expect(JSON.stringify(replay)).toBe(before)
  })

  it('gives bubbles only to the hour being shown, and they fade', () => {
    const player = new ReplayPlayer(replay)
    player.seek(30)
    player.togglePause()
    const speaking = () => VILLAGER_IDS.filter((id) => player.visibleThought(id) !== null)
    expect(speaking().length).toBe(Object.keys(replay.frames[29].thoughts).length)
    for (let ms = 0; ms <= BUBBLE_MS; ms += MAX_FRAME_MS) player.advance(MAX_FRAME_MS)
    expect(speaking()).toEqual([])
  })
})
