import { describe, expect, it } from 'vitest'
import {
  createWorld,
  tickAtStartOfDay,
  activePlan,
  sendWhisper,
  pendingWhisper,
  type LogEntry,
  type VillagerId,
  type WorldState,
} from '../engine/index.ts'
import { Coprocessor, MAX_CAP, type ChatClient } from './coprocessor.ts'
import type { ChatResult, Health } from './ollama-client.ts'

/** A fake model server: answers by looking at the system prompt's JSON keys. */
function fakeClient(opts: { health?: Health; fail?: boolean; plan?: unknown } = {}) {
  const events: string[] = []
  let concurrent = 0
  let maxConcurrent = 0
  let calls = 0
  let health: Health = opts.health ?? { ok: true, models: ['llama3.2:3b'], hasModel: true }
  let fail = opts.fail ?? false
  const client: ChatClient = {
    health: () => Promise.resolve(health),
    warmUp: () => {
      events.push('warmUp')
      return Promise.resolve(true)
    },
    unload: () => {
      events.push('unload')
      return Promise.resolve()
    },
    chatJson: async (system): Promise<ChatResult> => {
      calls++
      concurrent++
      maxConcurrent = Math.max(maxConcurrent, concurrent)
      await Promise.resolve()
      concurrent--
      if (fail) return { ok: false, reason: 'Ollama took too long to answer', attempts: 1 }
      if (system.includes('"believe"')) {
        return { ok: true, attempts: 1, value: { believe: 'yes', tell: 'Mei', about: 'Bruno' } }
      }
      if (system.includes('"opening"')) {
        return { ok: true, attempts: 1, value: { opening: 'Creator, all is well.' } }
      }
      if (system.includes('"focus"')) {
        return {
          ok: true,
          attempts: 1,
          value: (opts.plan as Record<string, unknown>) ?? {
            focus: 'socialize',
            target: 'Tavi',
            why: 'Be kind.',
          },
        }
      }
      if (system.includes('"reflection"')) {
        return { ok: true, attempts: 1, value: { reflection: 'A good day. I trust Bruno.' } }
      }
      return { ok: true, attempts: 1, value: { say: 'Hello there!', thought: 'Friendly.' } }
    },
  }
  return {
    client,
    events,
    stats: () => ({ calls, maxConcurrent }),
    setFail: (v: boolean) => (fail = v),
    setHealth: (h: Health) => (health = h),
  }
}

const at = (world: WorldState, day: number, hour: number) => {
  world.tick = tickAtStartOfDay(day) + hour
}

const talk = (villager: VillagerId, to: VillagerId, tick: number): LogEntry => ({
  tick,
  type: 'action',
  villager,
  action: { type: 'talk', with: to },
})

/** Most tests use three thinkers, to keep the call counts small and readable. */
async function readyCo(client: ChatClient, options = {}) {
  const co = new Coprocessor(client, { villagers: ['coco', 'tavi', 'mei'], ...options })
  await co.start()
  return co
}

describe('start', () => {
  it('becomes ready when the server and model are there', async () => {
    const co = await readyCo(fakeClient().client)
    expect(co.status().state).toBe('ready')
    expect(co.status().message).toContain('Coco, Tavi and Mei')
  })

  it('says so when Ollama is not running, without throwing', async () => {
    const f = fakeClient({ health: { ok: false, reason: 'Ollama is not running' } })
    const co = await readyCo(f.client)
    expect(co.status().state).toBe('down')
    expect(co.status().message).toContain('using their rules')
  })

  it('says so when the model is not downloaded', async () => {
    const f = fakeClient({ health: { ok: true, models: [], hasModel: false } })
    const co = await readyCo(f.client)
    expect(co.status().state).toBe('no-model')
  })

  it('does nothing while off', () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = new Coprocessor(f.client)
    at(world, 2, 8)
    co.beforeHour(world)
    expect(f.stats().calls).toBe(0)
    expect(co.status().state).toBe('off')
  })
})

describe('the full cast', () => {
  it('is the default: all six get a plan and a diary, with nothing dropped', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = new Coprocessor(f.client)
    await co.start()
    expect(co.status().message).toContain('all six villagers')
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    at(world, 2, 21)
    co.beforeHour(world)
    await co.idle()
    const count = (kind: string) => co.calls.filter((c) => c.kind === kind && c.ok).length
    // Six for today, six for tomorrow, six diaries.
    expect(count('plan')).toBe(12)
    expect(count('reflect')).toBe(6)
    expect(co.calls.some((c) => c.note.startsWith('dropped'))).toBe(false)
  })
})

describe('morning plans', () => {
  it('asks the three AI villagers, one call at a time, and applies answers at the next hour', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    expect(f.stats()).toEqual({ calls: 3, maxConcurrent: 1 })
    // Not applied yet: answers wait for the next hour boundary.
    expect(activePlan(world, 'mei')).toBeNull()
    at(world, 2, 9)
    co.beforeHour(world)
    expect(activePlan(world, 'mei')).toMatchObject({ focus: 'socialize', target: 'tavi' })
    expect(activePlan(world, 'coco')).toMatchObject({ focus: 'socialize', target: 'tavi' })
    // Tavi cannot plan to socialize with Tavi: the engine drops a self-target.
    expect(activePlan(world, 'tavi')).toMatchObject({ focus: 'socialize', target: null })
    expect(activePlan(world, 'bruno')).toBeNull()
  })

  it('asks only once per day per villager', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    for (const hour of [8, 9, 10, 11]) {
      at(world, 2, hour)
      co.beforeHour(world)
      await co.idle()
    }
    expect(f.stats().calls).toBe(3)
  })

  it('does not plan at night', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 3)
    co.beforeHour(world)
    await co.idle()
    expect(f.stats().calls).toBe(0)
  })

  it('drops a plan that arrives after the day changed', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    at(world, 3, 0)
    co.beforeHour(world)
    expect(activePlan(world, 'mei')).toBeNull()
    expect(co.calls.filter((c) => c.kind === 'plan').every((c) => c.applied === false)).toBe(true)
  })

  it('refuses a focus that is not on the menu and leaves the world alone', async () => {
    const world = createWorld(1)
    const f = fakeClient({ plan: { focus: 'conquer the island', target: null, why: '' } })
    const co = await readyCo(f.client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    const before = JSON.stringify({ v: world.villagers, r: world.relationships })
    at(world, 2, 9)
    co.beforeHour(world)
    expect(activePlan(world, 'mei')).toBeNull()
    expect(JSON.stringify({ v: world.villagers, r: world.relationships })).toBe(before)
    expect(co.calls.some((c) => c.note.includes('menu'))).toBe(true)
  })
})

describe('conversations and diaries', () => {
  it('gives an AI villager words when they talk, and ignores everyone else', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 12)
    co.afterHour(world, [talk('mei', 'tavi', world.tick), talk('bruno', 'luma', world.tick)])
    await co.idle()
    expect(f.stats().calls).toBe(1)
    at(world, 2, 13)
    co.beforeHour(world)
    const said = world.log.filter((e) => e.type === 'said')
    expect(said).toHaveLength(1)
    expect(said[0]).toMatchObject({ from: 'mei', to: 'tavi', text: 'Hello there!' })
  })

  it('skips a duplicate talk in the same hour', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 12)
    co.afterHour(world, [talk('mei', 'tavi', 1), talk('mei', 'tavi', 1)])
    await co.idle()
    expect(f.stats().calls).toBe(1)
  })

  it('drops a spoken line that is far too late', async () => {
    const world = createWorld(1)
    const co = await readyCo(fakeClient().client)
    at(world, 2, 8)
    co.afterHour(world, [talk('mei', 'tavi', world.tick)])
    await co.idle()
    at(world, 2, 21)
    co.beforeHour(world)
    expect(world.log.some((e) => e.type === 'said')).toBe(false)
  })

  it('writes a diary entry in the evening, once a day', async () => {
    const world = createWorld(1)
    const co = await readyCo(fakeClient().client, {
      summarizeDay: () => ['Mei gave Tavi 2 food.'],
    })
    for (const hour of [21, 22]) {
      at(world, 2, hour)
      co.beforeHour(world)
      await co.idle()
    }
    at(world, 2, 23)
    co.beforeHour(world)
    expect(world.minds.mei.memories).toHaveLength(1)
    expect(world.minds.mei.memories[0].text).toContain('trust Bruno')
    expect(world.minds.bruno.memories).toHaveLength(0)
  })
})

describe('the daily cap', () => {
  it('stops asking at the cap, says why, and starts fresh the next day', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client, { capPerDay: 2 })
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    expect(f.stats().calls).toBe(2)
    expect(co.status().callsToday).toBe(2)
    expect(co.status().message).toContain('Daily AI limit')
    at(world, 3, 8)
    co.beforeHour(world)
    await co.idle()
    expect(f.stats().calls).toBe(4)
    expect(co.status().callsToday).toBe(2)
  })

  it('puts plans ahead of chatter when the line is long', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client, { maxQueue: 3, talksPerDay: 10 })
    at(world, 2, 8)
    co.beforeHour(world)
    co.afterHour(world, [
      talk('mei', 'tavi', 1),
      talk('mei', 'bruno', 1),
      talk('tavi', 'mei', 1),
      talk('coco', 'mei', 1),
    ])
    await co.idle()
    const started = co.calls.filter((c) => !c.note.startsWith('dropped'))
    expect(started.map((c) => c.kind)).toEqual(['plan', 'plan', 'plan', 'talk'])
    // Mei's second chat in the same hour is rationed away, so only two talks reach the queue.
    expect(co.calls.filter((c) => c.note === 'dropped: too many waiting')).toHaveLength(2)
  })
})

describe('failures and fallback', () => {
  it('goes down after repeated failures, with a friendly message, and the island carries on', async () => {
    const world = createWorld(1)
    const f = fakeClient({ fail: true })
    const co = await readyCo(f.client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    expect(co.status().state).toBe('down')
    expect(co.status().message).toContain('using their rules')
    expect(co.calls.every((c) => !c.ok)).toBe(true)
  })

  it('checks the server again after the wait and recovers', async () => {
    const world = createWorld(1)
    const f = fakeClient({ fail: true })
    const co = await readyCo(f.client, { retryAfterHours: 4 })
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    expect(co.status().state).toBe('down')
    f.setFail(false)
    at(world, 2, 10)
    co.beforeHour(world)
    expect(co.status().state).toBe('down')
    at(world, 2, 13)
    co.beforeHour(world)
    await new Promise((r) => setTimeout(r, 0))
    expect(co.status().state).toBe('ready')
  })

  it('is not fazed by a client that throws', async () => {
    const world = createWorld(1)
    const client: ChatClient = {
      health: () => Promise.resolve({ ok: true, models: ['llama3.2:3b'], hasModel: true }),
      chatJson: () => Promise.reject(new Error('boom')),
    }
    const co = await readyCo(client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    expect(co.status().state).toBe('down')
  })

  it('ignores answers that arrive after it was switched off', async () => {
    const world = createWorld(1)
    const co = await readyCo(fakeClient().client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    co.stop()
    at(world, 2, 9)
    co.beforeHour(world)
    expect(activePlan(world, 'mei')).toBeNull()
    expect(co.status().state).toBe('off')
  })
})

describe('plans for tomorrow', () => {
  it('asks for tomorrow in the evening and puts the plan in place when the day begins', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    at(world, 2, 9)
    co.beforeHour(world)
    expect(f.stats().calls).toBe(3)

    at(world, 2, 16)
    co.beforeHour(world)
    await co.idle()
    expect(f.stats().calls).toBe(6)
    // The answers are in, but today's plan is untouched until tomorrow begins.
    at(world, 2, 22)
    co.beforeHour(world)
    expect(co.calls.filter((c) => c.kind === 'plan' && c.applied === null)).toHaveLength(3)

    at(world, 3, 0)
    co.beforeHour(world)
    expect(co.calls.filter((c) => c.kind === 'plan').every((c) => c.applied === true)).toBe(true)
    expect(activePlan(world, 'mei')?.day).toBe(3)

    // The new morning needs no second round of plans (the extra calls are bedtime diaries).
    at(world, 3, 8)
    co.beforeHour(world)
    await co.idle()
    expect(co.calls.filter((c) => c.kind === 'plan')).toHaveLength(6)
    expect(f.stats().calls).toBe(9)
  })

  it('asks for today first when the AI is switched on late, and tomorrow an hour later', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 17)
    co.beforeHour(world)
    await co.idle()
    expect(f.stats().calls).toBe(3)
    expect(co.calls.every((c) => c.kind === 'plan')).toBe(true)
    at(world, 2, 18)
    co.beforeHour(world)
    await co.idle()
    expect(f.stats().calls).toBe(6)
  })

  it('refuses a plan for tomorrow that arrives after tomorrow is over', async () => {
    const world = createWorld(1)
    const co = await readyCo(fakeClient().client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    at(world, 2, 16)
    co.beforeHour(world)
    await co.idle()
    at(world, 4, 0)
    co.beforeHour(world)
    const tomorrow = co.calls.filter((c) => c.kind === 'plan').slice(3)
    expect(tomorrow.every((c) => c.applied === false && c.note.includes('day changed'))).toBe(true)
  })
})

describe('rationing talk', () => {
  it('asks for one spoken line per speaker per three hours', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 12)
    co.afterHour(world, [talk('mei', 'tavi', world.tick)])
    at(world, 2, 13)
    co.afterHour(world, [talk('mei', 'bruno', world.tick)])
    at(world, 2, 14)
    co.afterHour(world, [talk('mei', 'tavi', world.tick)])
    await co.idle()
    expect(f.stats().calls).toBe(1)
    at(world, 2, 15)
    co.afterHour(world, [talk('mei', 'tavi', world.tick)])
    await co.idle()
    expect(f.stats().calls).toBe(2)
  })

  it('rations each speaker separately', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client, { talksPerDay: 10 })
    at(world, 2, 12)
    co.afterHour(world, [talk('mei', 'tavi', 1), talk('coco', 'mei', 1), talk('tavi', 'coco', 1)])
    await co.idle()
    expect(f.stats().calls).toBe(3)
  })
})

describe('speaking at trades and performances', () => {
  const trade = (from: VillagerId, to: VillagerId): LogEntry => ({
    tick: 1,
    type: 'trade',
    from,
    to,
    give: { food: 2 },
    get: { shells: 3 },
  })
  const show = (by: VillagerId, audience: VillagerId[]): LogEntry => ({
    tick: 1,
    type: 'performance',
    by,
    audience,
    festival: false,
  })

  async function saidAfter(entry: LogEntry) {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 12)
    co.afterHour(world, [entry])
    await co.idle()
    at(world, 2, 13)
    co.beforeHour(world)
    return world.log.flatMap((e) => (e.type === 'said' ? [`${e.from}>${e.to}`] : []))
  }

  it('lets an AI trader speak, whichever side of the trade they are on', async () => {
    expect(await saidAfter(trade('tavi', 'bruno'))).toStrictEqual(['tavi>bruno'])
    expect(await saidAfter(trade('bruno', 'mei'))).toStrictEqual(['mei>bruno'])
    expect(await saidAfter(trade('bruno', 'luma'))).toStrictEqual([])
  })

  it('lets an AI performer address the audience, or an AI listener reply', async () => {
    expect(await saidAfter(show('coco', ['bruno', 'mei']))).toStrictEqual(['coco>bruno'])
    expect(await saidAfter(show('gizmo', ['bruno', 'mei']))).toStrictEqual(['mei>gizmo'])
    expect(await saidAfter(show('coco', []))).toStrictEqual([])
  })
})

describe('the daily talk budget', () => {
  it('asks for two spoken lines a day, then starts again the next day', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client, { talksPerDay: 2 })
    at(world, 2, 12)
    co.afterHour(world, [talk('mei', 'tavi', 1), talk('coco', 'mei', 1), talk('tavi', 'coco', 1)])
    at(world, 2, 18)
    co.afterHour(world, [talk('mei', 'tavi', world.tick)])
    await co.idle()
    expect(f.stats().calls).toBe(2)
    at(world, 3, 3)
    co.beforeHour(world)
    co.afterHour(world, [talk('mei', 'tavi', world.tick)])
    await co.idle()
    expect(f.stats().calls).toBe(3)
  })

  it('answers talk before a waiting diary, because a line goes stale and a diary does not', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    // Evening: the three diaries are queued first, then someone speaks.
    at(world, 2, 21)
    co.beforeHour(world)
    co.afterHour(world, [talk('mei', 'tavi', world.tick)])
    await co.idle()
    const kinds = co.calls.map((c) => c.kind)
    expect(kinds.indexOf('talk')).toBeLessThan(kinds.lastIndexOf('reflect'))
    expect(kinds.filter((k) => k === 'reflect')).toHaveLength(3)
  })
})

describe('warming the model', () => {
  it('loads the model before saying it is ready', async () => {
    const f = fakeClient()
    const co = new Coprocessor(f.client)
    const starting = co.start()
    expect(co.status().state).toBe('checking')
    await starting
    expect(f.events).toStrictEqual(['warmUp'])
    expect(co.status().state).toBe('ready')
  })

  it('does not load a model that is not there', async () => {
    const f = fakeClient({ health: { ok: true, models: [], hasModel: false } })
    await new Coprocessor(f.client).start()
    expect(f.events).toStrictEqual([])
  })

  it('frees the model when switched off', async () => {
    const f = fakeClient()
    const co = await readyCo(f.client)
    co.stop()
    expect(f.events).toStrictEqual(['warmUp', 'unload'])
  })

  it('works with a client that has no warm-up or unload', async () => {
    const co = new Coprocessor({
      health: () => Promise.resolve({ ok: true, models: ['llama3.2:3b'], hasModel: true }),
      chatJson: () => Promise.resolve({ ok: true, value: {}, attempts: 1 }),
    })
    await co.start()
    co.stop()
    expect(co.status().state).toBe('off')
  })
})

describe('forget (a different island)', () => {
  it('drops waiting answers, plans and the call count, and stays on', async () => {
    const world = createWorld(1)
    const f = fakeClient()
    const co = await readyCo(f.client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    co.forget()
    expect(co.status().callsToday).toBe(0)
    expect(co.status().state).toBe('ready')
    // The old island's answers never reach the new one.
    const fresh = createWorld(2)
    at(fresh, 2, 9)
    co.beforeHour(fresh)
    expect(activePlan(fresh, 'mei')).toBeNull()
    await co.idle()
    // ...and the new island is asked for its own plans (a second round of three).
    expect(f.stats().calls).toBe(6)
  })
})

describe('safety and logging', () => {
  it('logs every call with its outcome', async () => {
    const world = createWorld(1)
    const co = await readyCo(fakeClient().client)
    at(world, 2, 8)
    co.beforeHour(world)
    await co.idle()
    at(world, 2, 9)
    co.beforeHour(world)
    expect(co.calls).toHaveLength(3)
    expect(co.calls[0]).toMatchObject({ kind: 'plan', ok: true, applied: true, attempts: 1 })
  })

  it('words and plans never change needs, inventory or feelings', async () => {
    const world = createWorld(1)
    const co = await readyCo(fakeClient().client)
    const before = JSON.stringify({ v: world.villagers, r: world.relationships, s: world.places })
    at(world, 2, 8)
    const frozen = JSON.stringify({ v: world.villagers, r: world.relationships, s: world.places })
    expect(frozen).toBe(before)
    co.beforeHour(world)
    co.afterHour(world, [talk('mei', 'tavi', world.tick)])
    await co.idle()
    at(world, 2, 9)
    co.beforeHour(world)
    expect(JSON.stringify({ v: world.villagers, r: world.relationships, s: world.places })).toBe(
      before,
    )
  })
})

describe('whispers', () => {
  const morning = () => {
    const world = createWorld(1)
    at(world, 1, 8)
    sendWhisper(world, 'tavi', 'Bruno hides shells.')
    return world
  }

  it('asks the model first, then applies its decision the next hour', async () => {
    const fake = fakeClient()
    const co = await readyCo(fake.client)
    const world = morning()
    co.beforeHour(world)
    expect(co.handlesWhisper('tavi', world)).toBe(true)
    await co.idle()
    expect(co.calls[0]?.kind).toBe('whisper')
    at(world, 1, 9)
    co.beforeHour(world)
    expect(world.minds.tavi.whispers[0]?.stance).toBe('believed')
    expect(world.relationships.tavi.bruno).toBeLessThan(0)
    expect(pendingWhisper(world, 'mei')).toMatchObject({ from: 'tavi' })
    expect(world.log.some((e) => e.type === 'said' && e.to === 'mei' && e.owner)).toBe(true)
  })

  it('leaves it to the rules when the model fails, is off or is over the cap', async () => {
    const off = new Coprocessor(fakeClient().client)
    expect(off.handlesWhisper('tavi', morning())).toBe(false)

    for (const options of [{ capPerDay: 0 }, {}]) {
      const co = await readyCo(fakeClient({ fail: true }).client, options)
      const world = morning()
      co.beforeHour(world)
      await co.idle()
      expect(co.handlesWhisper('tavi', world)).toBe(false)
    }
  })

  it('does not handle villagers who think with rules', async () => {
    const co = await readyCo(fakeClient().client)
    const world = createWorld(1)
    sendWhisper(world, 'luma', 'The summit is calling.')
    co.beforeHour(world)
    expect(co.handlesWhisper('luma', world)).toBe(false)
  })
})

describe('budget controls', () => {
  it('asks nothing while paused, and asks what it dropped once resumed', async () => {
    const fake = fakeClient()
    const co = await readyCo(fake.client)
    const world = createWorld(1)
    at(world, 1, 8)
    co.setPaused(true)
    co.beforeHour(world)
    await co.idle()
    expect(fake.stats().calls).toBe(0)
    expect(co.status()).toMatchObject({ paused: true, queued: 0 })
    expect(co.status().message).toContain('paused')

    co.setPaused(false)
    co.beforeHour(world)
    await co.idle()
    expect(fake.stats().calls).toBe(3)
  })

  it('drops the queue when paused mid-way, keeping the call already sent', async () => {
    const fake = fakeClient()
    const co = await readyCo(fake.client)
    const world = createWorld(1)
    at(world, 1, 8)
    co.beforeHour(world)
    co.setPaused(true)
    await co.idle()
    expect(fake.stats().calls).toBe(1)
    expect(co.calls.filter((c) => c.note === 'dropped: AI paused')).toHaveLength(2)

    co.setPaused(false)
    at(world, 1, 9)
    co.beforeHour(world)
    await co.idle()
    expect(fake.stats().calls).toBe(3)
  })

  it('leaves whispers to the rules while paused', async () => {
    const co = await readyCo(fakeClient().client)
    const world = createWorld(1)
    sendWhisper(world, 'tavi', 'x')
    co.setPaused(true)
    co.beforeHour(world)
    expect(co.handlesWhisper('tavi', world)).toBe(false)
  })

  it('takes a new cap at once, within limits, and asks more when it is raised', async () => {
    const fake = fakeClient()
    const co = await readyCo(fake.client, { capPerDay: 1 })
    const world = createWorld(1)
    at(world, 1, 8)
    co.beforeHour(world)
    await co.idle()
    expect(fake.stats().calls).toBe(1)

    co.setCap(10)
    co.beforeHour(world)
    await co.idle()
    expect(fake.stats().calls).toBe(3)

    co.setCap(-5)
    expect(co.status().cap).toBe(0)
    co.setCap(9999)
    expect(co.status().cap).toBe(MAX_CAP)
    co.setCap(Number.NaN)
    expect(co.status().cap).toBe(MAX_CAP)
  })

  it('keeps what the model replied in the call log', async () => {
    const co = await readyCo(fakeClient().client)
    const world = createWorld(1)
    at(world, 1, 8)
    co.beforeHour(world)
    await co.idle()
    expect(co.calls[0]?.answer).toContain('"focus":"socialize"')
  })
})

describe('the angel', () => {
  it('words a report only when the model is free to, and logs the call', async () => {
    const co = await readyCo(fakeClient().client)
    expect(await co.narrate('troubled', 30)).toBe('Creator, all is well.')
    expect(co.calls.at(-1)).toMatchObject({ kind: 'angel', villager: 'angel', applied: true })
    expect(co.status().callsToday).toBe(1)

    co.setPaused(true)
    expect(await co.narrate('quiet', 30)).toBeNull()
    co.setPaused(false)
    co.setCap(1)
    expect(await co.narrate('quiet', 30)).toBeNull()
    expect(await new Coprocessor(fakeClient().client).narrate('quiet', 30)).toBeNull()
  })
})
