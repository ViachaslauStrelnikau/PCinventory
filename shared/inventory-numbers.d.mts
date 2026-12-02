export type InventoryNumberOwner = { kind: 'computers' | 'peripherals'; id: string };
export function inventoryNumberKey(value: string): string;
export function inventoryNumberOwners(cards: Iterable<InventoryNumberOwner & { number: string }>): Map<string, InventoryNumberOwner[]>;
