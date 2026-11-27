// All tunable numbers from the GDD live here. Change numbers here, not in logic.
// GDD references are given per section so the designer can tune against the doc.

export const BALANCE = {
  /** §12.2 fixed simulation rate. */
  ticksPerSecond: 20,

  /** §4.2 starting state of each run. */
  start: {
    potatoes: 5,
    coins: 0,
    fieldSize: 3,
  },

  /** §3.1 field. */
  field: {
    baseMaxSize: 12,
    /** §10 logical tile size (px). */
    tileSize: 48,
    /** §3.1 minimum on-screen tile size before the field becomes pannable. */
    minTileScreenSize: 32,
  },

  /** §3.3 growth. */
  growth: {
    baseGrowTime: 12, // seconds, watered
    dryGrowthMultiplier: 0.25,
    minGrowTime: 1, // Tilled Soil floor
  },

  /** §3.3 harvest. */
  harvest: {
    baseYield: 3,
  },

  /** §8.1 terrain. */
  terrain: {
    rockChance: 0.1,
    fertileChance: 0.05,
    fertileYieldMult: 1.5,
    rockHitsToClear: 3,
    /** Hoe level at which one hit clears a rock (§3.2a, GDD v0.2). */
    hoeLevelForOneHitRock: 1,
  },

  /** §4.3 market. */
  market: {
    baseSellPrice: 1,
    seedPotatoCost: 2,
    defaultSeedReserve: 10,
  },

  /** §4.4 brush progression by upgrade level. 'field' = whole field. */
  brushSizes: [1, 2, 3, 4, 5, 7, 'field'] as const,

  /** §4.4 run upgrades: cost(level) = baseCost × growth^level. */
  upgrades: {
    fieldSize: { baseCost: 25, growth: 3.5 }, // max level derived from fieldSizeMax
    wateringCan: { baseCost: 10, growth: 6, maxLevel: 6 },
    seedBag: { baseCost: 15, growth: 6, maxLevel: 6 },
    hoe: { baseCost: 20, growth: 6, maxLevel: 6 },
    fertilizer: { baseCost: 40, growth: 1.9, maxLevel: 20, yieldAdd: 1 },
    tilledSoil: { baseCost: 30, growth: 2.2, maxLevel: 15, growTimeMul: 0.9 },
    marketStall: { baseCost: 50, growth: 2.0, maxLevel: Infinity, sellPriceMul: 1.15 },
    sprinklers: { baseCost: 200, growth: 2.5, maxLevel: 10 },
    farmhands: { baseCost: 750, growth: 2.2, maxLevel: 10 },
  },

  /** §4.4 teaser reveal conditions (used from M2). */
  unlocks: {
    sprinklersRunCoins: 100,
    farmhandsFieldSizeLevel: 2,
  },

  /** §4.5 automation (M2). */
  automation: {
    sprinklerRadius: 1,
    farmhandInterval: 2.0,
  },

  /** §5.1 prestige (M3). */
  prestige: {
    retireMinRunCoins: 10_000,
    gsDivisor: 1000,
  },

  /** §12.2 saves. */
  save: {
    autosaveSeconds: 10, // §12.5 (v0.3)
  },

  /** §3.4 juice. */
  juice: {
    maxAnimMs: 300,
  },
} as const;

export type BrushSize = (typeof BALANCE.brushSizes)[number];
