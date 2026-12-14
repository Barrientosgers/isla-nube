/**
 * Isla Nube world engine: public API.
 *
 * Pure TypeScript: no browser APIs, no Node APIs, no network. The engine is the
 * single source of truth for the island; brains (rules or AI) can only act on it
 * through defined actions.
 */

export const ENGINE_VERSION = '0.1.0'

export const ISLAND_NAME = 'Isla Nube'

export * from './cast.ts'
export * from './commandments.ts'
export * from './compact.ts'
export * from './language.ts'
export * from './log.ts'
export * from './minds.ts'
export * from './miracles.ts'
export * from './places.ts'
export * from './prophecies.ts'
export * from './resources.ts'
export * from './reveal.ts'
export * from './rng.ts'
export * from './time.ts'
export * from './translator.ts'
export * from './visitor.ts'
export * from './world.ts'
export * from './worship.ts'
export * from './actions.ts'
export * from './events.ts'
export * from './goals.ts'
export * from './inventions.ts'
export * from './needs.ts'
export * from './step.ts'
export * from './speech.ts'
export * from './structures.ts'
export * from './suspicion.ts'
