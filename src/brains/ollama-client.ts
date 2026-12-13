/**
 * A small client for a local Ollama server (https://docs.ollama.com/api).
 *
 * Design rules:
 *  - `fetch` is injected, so tests talk to a fake server and the real app passes
 *    the browser's fetch. Nothing here knows about the world or the villagers.
 *  - It never throws for a failing server. Every method returns a result that says
 *    what went wrong, so the caller can fall back to RuleBrain with a friendly message.
 *  - The model's text is untrusted. `chatJson` only promises "this parsed as a JSON
 *    object"; the engine's validating functions decide what to do with it.
 */

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface OllamaConfig {
  /** Where the server listens. Ollama's default is http://127.0.0.1:11434. */
  baseUrl: string
  /** The model to ask, for example "llama3.2:3b". */
  model: string
  /** Give up on one request after this long. A cold model start took 8 to 18 s when measured. */
  timeoutMs: number
  /** Context window. 2048 is what the timing test used. */
  numCtx: number
  temperature: number
}

export const DEFAULT_OLLAMA: OllamaConfig = {
  baseUrl: 'http://127.0.0.1:11434',
  model: 'llama3.2:3b',
  timeoutMs: 30_000,
  numCtx: 2048,
  temperature: 0.7,
}

/** How long Ollama keeps the model loaded after a call. */
const KEEP_ALIVE = '10m'

export type Health =
  { ok: true; models: string[]; hasModel: boolean } | { ok: false; reason: string }

export type ChatResult =
  | { ok: true; value: Record<string, unknown>; attempts: number }
  | { ok: false; reason: string; attempts: number }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A short, friendly explanation for a thrown fetch error. */
function describeError(err: unknown): string {
  if (err instanceof Error && err.name === 'AbortError') return 'Ollama took too long to answer'
  return 'Ollama is not running (or the browser was not allowed to reach it)'
}

export class OllamaClient {
  readonly config: OllamaConfig
  private readonly doFetch: FetchLike

  constructor(doFetch: FetchLike, config: Partial<OllamaConfig> = {}) {
    this.doFetch = doFetch
    this.config = { ...DEFAULT_OLLAMA, ...config }
  }

  /** Fetch with a deadline. Resolves to the response, or throws (caller catches). */
  private async timedFetch(path: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs)
    try {
      return await this.doFetch(this.config.baseUrl + path, { ...init, signal: controller.signal })
    } finally {
      clearTimeout(timer)
    }
  }

  /** Is the server up, and is our model downloaded? */
  async health(): Promise<Health> {
    try {
      const res = await this.timedFetch('/api/tags', { method: 'GET' })
      if (!res.ok) return { ok: false, reason: `Ollama answered with status ${res.status}` }
      const body: unknown = await res.json()
      const list = isRecord(body) && Array.isArray(body.models) ? body.models : []
      const models = list.flatMap((m) =>
        isRecord(m) && typeof m.name === 'string' ? [m.name] : [],
      )
      return { ok: true, models, hasModel: models.includes(this.config.model) }
    } catch (err) {
      return { ok: false, reason: describeError(err) }
    }
  }

  /**
   * Load the model into memory and keep it there, so the first real question does not
   * pay the 8 to 18 s start-up measured on a cold model. Never throws.
   */
  async warmUp(): Promise<boolean> {
    try {
      const res = await this.timedFetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The context size must match the real questions: Ollama reloads the model when it
        // differs (measured: a warm-up without it made the first real call take 9.4 s, not 1.6 s).
        body: JSON.stringify({
          model: this.config.model,
          keep_alive: KEEP_ALIVE,
          options: { num_ctx: this.config.numCtx },
        }),
      })
      return res.ok
    } catch {
      return false
    }
  }

  /** Free the model's memory (an 8 GB computer notices 2 GB). Never throws. */
  async unload(): Promise<void> {
    try {
      await this.timedFetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.config.model, keep_alive: 0 }),
      })
    } catch {
      // Nothing to do: the server is gone, so the model is gone too.
    }
  }

  /**
   * Ask the model for one JSON object. Retries once if the reply is not valid JSON
   * (small models sometimes ramble); a network failure or timeout is not retried,
   * because the server is probably down or overloaded and retrying only adds delay.
   */
  async chatJson(system: string, user: string): Promise<ChatResult> {
    let reason = 'no attempt made'
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await this.timedFetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: this.config.model,
            stream: false,
            format: 'json',
            keep_alive: KEEP_ALIVE,
            options: { temperature: this.config.temperature, num_ctx: this.config.numCtx },
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
          }),
        })
        if (!res.ok)
          return {
            ok: false,
            reason: `Ollama answered with status ${res.status}`,
            attempts: attempt,
          }

        const body: unknown = await res.json()
        const content = isRecord(body) && isRecord(body.message) ? body.message.content : undefined
        if (typeof content !== 'string') {
          reason = 'the reply had no text'
          continue
        }
        const parsed: unknown = JSON.parse(content)
        if (!isRecord(parsed)) {
          reason = 'the reply was not a JSON object'
          continue
        }
        return { ok: true, value: parsed, attempts: attempt }
      } catch (err) {
        if (err instanceof SyntaxError) {
          reason = 'the reply was not valid JSON'
          continue
        }
        return { ok: false, reason: describeError(err), attempts: attempt }
      }
    }
    return { ok: false, reason, attempts: 2 }
  }
}
