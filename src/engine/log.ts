/**
 * The event log: a structured record of everything that happens.
 *
 * The newspaper, History Book, "While you were away" recap and replays are all
 * built from this list later, so entries are data (not sentences). Each kind of
 * entry is one member of a union, so TypeScript checks every field.
 * Step 2 of Phase 1 adds entries for actions, events and needs.
 */

export type LogEntry = { tick: number } & { type: 'world-created'; seed: number }

export type LogType = LogEntry['type']
