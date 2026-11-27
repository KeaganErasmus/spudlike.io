// §7 Potato varieties. Inventory is tracked per variety from M1; only Yukon Gold is available until Ring 1.

export type VarietyId = 'yukon' | 'fingerling' | 'russet' | 'purple' | 'radioactive';

export interface Variety {
  id: VarietyId;
  name: string;
  growTimeMult: number;
  yieldMult: number;
  sellMult: number;
  /** Market price of one seed potato, in coins. null = not sold at the market. */
  seedCost: number | null;
  /** Colour used for the potato drawing (hex). */
  color: number;
  /** Available without unlocks. */
  startsUnlocked: boolean;
}

export const VARIETIES: Record<VarietyId, Variety> = {
  yukon: { id: 'yukon', name: 'Yukon Gold', growTimeMult: 1.0, yieldMult: 1.0, sellMult: 1.0, seedCost: null, color: 0xd9a84e, startsUnlocked: true },
  fingerling: { id: 'fingerling', name: 'Fingerling', growTimeMult: 0.5, yieldMult: 0.6, sellMult: 1.0, seedCost: 5, color: 0xc9a77c, startsUnlocked: false },
  russet: { id: 'russet', name: 'Russet', growTimeMult: 1.8, yieldMult: 2.2, sellMult: 1.0, seedCost: 8, color: 0x9b6b43, startsUnlocked: false },
  purple: { id: 'purple', name: 'Purple Majesty', growTimeMult: 1.2, yieldMult: 0.7, sellMult: 3.0, seedCost: 25, color: 0x6b3f8f, startsUnlocked: false },
  radioactive: { id: 'radioactive', name: 'Radioactive', growTimeMult: 0.8, yieldMult: 1.0, sellMult: 2.0, seedCost: null, color: 0x7fe04a, startsUnlocked: false },
};

export const VARIETY_IDS = Object.keys(VARIETIES) as VarietyId[];
export const DEFAULT_VARIETY: VarietyId = 'yukon';
