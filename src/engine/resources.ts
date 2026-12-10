/** The four resources on the island. Shells are the money. */
export const RESOURCE_KINDS = ['food', 'wood', 'stone', 'shells'] as const

export type ResourceKind = (typeof RESOURCE_KINDS)[number]

export type Inventory = Record<ResourceKind, number>

export function emptyInventory(): Inventory {
  return { food: 0, wood: 0, stone: 0, shells: 0 }
}
