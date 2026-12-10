/**
 * Seeded random number generator (sfc32: "Small Fast Counting", 32-bit).
 *
 * Why not Math.random()? It can't be seeded, so a run could never be replayed.
 * Here the generator's whole state is four unsigned 32-bit numbers stored inside
 * the world, as plain JSON. Same seed => same sequence, even across save/load.
 *
 * The functions mutate the state array in place, which is how the world
 * "consumes" randomness as it advances.
 */

export type RngState = [number, number, number, number]

/** Expand a seed into a well-mixed 4-word state (splitmix32), then warm up. */
export function seedRng(seed: number): RngState {
  let x = seed >>> 0
  const words: number[] = []
  for (let i = 0; i < 4; i++) {
    x = (x + 0x9e3779b9) | 0
    let z = x
    z = Math.imul(z ^ (z >>> 16), 0x21f0f16f)
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
    z ^= z >>> 15
    words.push(z >>> 0)
  }
  const state: RngState = [words[0], words[1], words[2], words[3]]
  // Discard the first outputs so similar seeds diverge quickly.
  for (let i = 0; i < 15; i++) nextU32(state)
  return state
}

/** Next unsigned 32-bit integer. Advances the state. */
export function nextU32(state: RngState): number {
  let [a, b, c, d] = state
  const t = (((a + b) | 0) + d) | 0
  d = (d + 1) | 0
  a = b ^ (b >>> 9)
  b = (c + (c << 3)) | 0
  c = (c << 21) | (c >>> 11)
  c = (c + t) | 0
  state[0] = a >>> 0
  state[1] = b >>> 0
  state[2] = c >>> 0
  state[3] = d >>> 0
  return t >>> 0
}

/** Float in [0, 1). */
export function nextFloat(state: RngState): number {
  return nextU32(state) / 4294967296
}

/** Integer in [min, max], both inclusive. */
export function randInt(state: RngState, min: number, max: number): number {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new RangeError(`randInt: invalid range [${min}, ${max}]`)
  }
  return min + Math.floor(nextFloat(state) * (max - min + 1))
}

/** True with probability p (0..1). */
export function chance(state: RngState, p: number): boolean {
  return nextFloat(state) < p
}

/** A random element of a non-empty list. */
export function pick<T>(state: RngState, items: readonly T[]): T {
  if (items.length === 0) throw new RangeError('pick: empty list')
  return items[randInt(state, 0, items.length - 1)]
}
