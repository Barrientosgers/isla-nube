import { describe, expect, it } from 'vitest'
import { OllamaClient, type FetchLike } from './ollama-client.ts'

/** A fake Ollama server: answers each call with the next canned reply. */
function fakeServer(replies: Array<() => Response | Promise<Response>>) {
  const calls: Array<{ url: string; body: unknown; signal: AbortSignal | undefined }> = []
  let i = 0
  const fetchLike: FetchLike = async (url, init) => {
    calls.push({
      url,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
      signal: init?.signal ?? undefined,
    })
    const reply = replies[Math.min(i, replies.length - 1)]
    i++
    return reply()
  }
  return { fetchLike, calls }
}

const json =
  (body: unknown, status = 200) =>
  () =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const chat = (content: string) => json({ message: { role: 'assistant', content } })

describe('OllamaClient.health', () => {
  it('reports the models and whether ours is downloaded', async () => {
    const { fetchLike } = fakeServer([
      json({ models: [{ name: 'llama3.2:3b' }, { name: 'x:1b' }] }),
    ])
    const h = await new OllamaClient(fetchLike).health()
    expect(h).toEqual({ ok: true, models: ['llama3.2:3b', 'x:1b'], hasModel: true })
  })

  it('says so when the model is missing', async () => {
    const { fetchLike } = fakeServer([json({ models: [] })])
    const h = await new OllamaClient(fetchLike).health()
    expect(h).toEqual({ ok: true, models: [], hasModel: false })
  })

  it('turns a refused connection into a friendly reason, not a throw', async () => {
    const fetchLike: FetchLike = () => Promise.reject(new TypeError('Failed to fetch'))
    const h = await new OllamaClient(fetchLike).health()
    expect(h.ok).toBe(false)
    if (!h.ok) expect(h.reason).toMatch(/not running/)
  })

  it('reports an error status', async () => {
    const { fetchLike } = fakeServer([json({}, 500)])
    const h = await new OllamaClient(fetchLike).health()
    expect(h).toEqual({ ok: false, reason: 'Ollama answered with status 500' })
  })

  it('survives a malformed tag list', async () => {
    const { fetchLike } = fakeServer([json({ models: [1, null, { name: 'a' }, { nope: true }] })])
    const h = await new OllamaClient(fetchLike, { model: 'a' }).health()
    expect(h).toEqual({ ok: true, models: ['a'], hasModel: true })
  })
})

describe('OllamaClient.chatJson', () => {
  it('sends the model, JSON mode and the context window, and parses the reply', async () => {
    const { fetchLike, calls } = fakeServer([chat('{"say":"hi"}')])
    const r = await new OllamaClient(fetchLike).chatJson('sys', 'usr')
    expect(r).toEqual({ ok: true, value: { say: 'hi' }, attempts: 1 })
    expect(calls[0].url).toBe('http://127.0.0.1:11434/api/chat')
    expect(calls[0].body).toMatchObject({
      model: 'llama3.2:3b',
      stream: false,
      format: 'json',
      options: { num_ctx: 2048 },
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'usr' },
      ],
    })
  })

  it('retries once when the reply is not JSON, then succeeds', async () => {
    const { fetchLike, calls } = fakeServer([chat('Sure! Here you go'), chat('{"ok":1}')])
    const r = await new OllamaClient(fetchLike).chatJson('s', 'u')
    expect(r).toEqual({ ok: true, value: { ok: 1 }, attempts: 2 })
    expect(calls).toHaveLength(2)
  })

  it('gives up after two bad replies', async () => {
    const { fetchLike, calls } = fakeServer([chat('nope'), chat('[1,2]')])
    const r = await new OllamaClient(fetchLike).chatJson('s', 'u')
    expect(r).toEqual({ ok: false, reason: 'the reply was not a JSON object', attempts: 2 })
    expect(calls).toHaveLength(2)
  })

  it('does not accept arrays or scalars as an object', async () => {
    const { fetchLike } = fakeServer([chat('42')])
    const r = await new OllamaClient(fetchLike).chatJson('s', 'u')
    expect(r.ok).toBe(false)
  })

  it('does not retry when the server is down', async () => {
    let n = 0
    const fetchLike: FetchLike = () => {
      n++
      return Promise.reject(new TypeError('Failed to fetch'))
    }
    const r = await new OllamaClient(fetchLike).chatJson('s', 'u')
    expect(r.ok).toBe(false)
    expect(n).toBe(1)
  })

  it('does not retry on an error status', async () => {
    const { fetchLike, calls } = fakeServer([json({ error: 'model not found' }, 404)])
    const r = await new OllamaClient(fetchLike).chatJson('s', 'u')
    expect(r).toEqual({ ok: false, reason: 'Ollama answered with status 404', attempts: 1 })
    expect(calls).toHaveLength(1)
  })

  it('copes with a reply that has no message', async () => {
    const { fetchLike } = fakeServer([json({ done: true }), json({ message: { content: 5 } })])
    const r = await new OllamaClient(fetchLike).chatJson('s', 'u')
    expect(r).toEqual({ ok: false, reason: 'the reply had no text', attempts: 2 })
  })

  it('times out a slow server with a friendly reason', async () => {
    const fetchLike: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        )
      })
    const r = await new OllamaClient(fetchLike, { timeoutMs: 20 }).chatJson('s', 'u')
    expect(r).toEqual({ ok: false, reason: 'Ollama took too long to answer', attempts: 1 })
  })
})

describe('OllamaClient.warmUp and unload', () => {
  it('warmUp asks Ollama to load the model and keep it for a while', async () => {
    const { fetchLike, calls } = fakeServer([json({ done: true })])
    const ok = await new OllamaClient(fetchLike).warmUp()
    expect(ok).toBe(true)
    expect(calls[0].url).toBe('http://127.0.0.1:11434/api/generate')
    // Same context size as the real questions, or Ollama reloads the model on the first one.
    expect(calls[0].body).toStrictEqual({
      model: 'llama3.2:3b',
      keep_alive: '10m',
      options: { num_ctx: 2048 },
    })
  })

  it('warmUp reports failure without throwing', async () => {
    const down: FetchLike = () => Promise.reject(new TypeError('Failed to fetch'))
    expect(await new OllamaClient(down).warmUp()).toBe(false)
    const { fetchLike } = fakeServer([json({}, 500)])
    expect(await new OllamaClient(fetchLike).warmUp()).toBe(false)
  })

  it('unload sets keep_alive to 0 and never throws', async () => {
    const { fetchLike, calls } = fakeServer([json({ done: true })])
    await new OllamaClient(fetchLike).unload()
    expect(calls[0].body).toStrictEqual({ model: 'llama3.2:3b', keep_alive: 0 })
    const down: FetchLike = () => Promise.reject(new TypeError('Failed to fetch'))
    await expect(new OllamaClient(down).unload()).resolves.toBeUndefined()
  })

  it('every chat keeps the model loaded for a while', async () => {
    const { fetchLike, calls } = fakeServer([chat('{"a":1}')])
    await new OllamaClient(fetchLike).chatJson('s', 'u')
    expect(calls[0].body).toMatchObject({ keep_alive: '10m' })
  })
})
