/**
 * The difference between two plain-JSON objects, so a replay can store what
 * changed each hour instead of the whole island.
 *
 * Objects are compared key by key. Arrays and simple values that changed are
 * stored whole, which keeps applying a patch easy to get right.
 */

export interface Patch {
  /** Keys with a new value. */
  set?: Record<string, unknown>
  /** Keys that are gone. */
  del?: string[]
  /** Objects that changed inside. */
  sub?: Record<string, Patch>
}

type Json = Record<string, unknown>

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function same(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/** What turns `before` into `after`, or null if they are the same. */
export function diff(before: object, after: object): Patch | null {
  const a = before as Json
  const b = after as Json
  const patch: Patch = {}
  for (const key of Object.keys(b)) {
    const from = a[key]
    const to = b[key]
    if (Object.hasOwn(a, key) && isObject(from) && isObject(to)) {
      const inner = diff(from, to)
      if (inner) (patch.sub ??= {})[key] = inner
    } else if (!Object.hasOwn(a, key) || !same(from, to)) {
      ;(patch.set ??= {})[key] = structuredClone(to)
    }
  }
  for (const key of Object.keys(a)) if (!Object.hasOwn(b, key)) (patch.del ??= []).push(key)
  return patch.set || patch.del || patch.sub ? patch : null
}

/** Keys that would reach outside the object being patched. */
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype'])

/** Change `target` in place. Patches come from a file, so odd keys are skipped. */
export function applyPatch(target: object, patch: Patch): void {
  const t = target as Json
  for (const key of patch.del ?? []) if (!FORBIDDEN.has(key)) delete t[key]
  for (const [key, value] of Object.entries(patch.set ?? {}))
    if (!FORBIDDEN.has(key)) t[key] = structuredClone(value)
  for (const [key, inner] of Object.entries(patch.sub ?? {})) {
    const child = t[key]
    if (!FORBIDDEN.has(key) && Object.hasOwn(t, key) && isObject(child)) applyPatch(child, inner)
  }
}
