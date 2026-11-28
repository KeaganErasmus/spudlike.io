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

  /** §3.6 (v1.7) first-time tutorial. Fixed numbers, independent of the tuning levers. */
  tutorial: {
    /** The tutorial crop's grow time (s), instead of the normal 12 s. */
    tutorialGrowTime: 4,
    startPotatoes: 1,
    /** "Clear the Land" card: a fixed 1 🪙, not scaled by upgradeCostMultiplier and not a Field Size level. */
    clearLandCost: 1,
  },

  /** §3.4 / §6.3 v1.0 hold-to-farm repeat interval (ms) by Firm Grip level 1 / 2 / 3. No node = no repeat. */
  firmGripRepeatMs: [1000, 500, 250],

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

  /** §4.4 run upgrades (GDD v1.2, balance pass #2): cost(level) = baseCost × upgradeCostMultiplier × growth^level. */
  upgrades: {
    fieldSize: { baseCost: 50, growth: 2.2 }, // max level derived from fieldSizeMax (9, +3 with Bigger Barn)
    wateringCan: { baseCost: 10, growth: 3.5, maxLevel: 6 },
    seedBag: { baseCost: 15, growth: 3.5, maxLevel: 6 },
    hoe: { baseCost: 20, growth: 3.5, maxLevel: 6 },
    fertilizer: { baseCost: 40, growth: 1.8, maxLevel: 10, yieldAdd: 1 },
    tilledSoil: { baseCost: 30, growth: 1.8, maxLevel: 10, growTimeMul: 0.9 },
    marketStall: { baseCost: 50, growth: 1.8, maxLevel: 10, sellPriceMul: 1.2 },
    sprinklers: { baseCost: 200, growth: 1.8, maxLevel: 8 },
    farmhands: { baseCost: 500, growth: 1.6, maxLevel: 8 },
    // §4.7 Automation II (v1.5)
    tractor: { baseCost: 2500, growth: 1, maxLevel: 1, speed: 1.5 },
    seeder: { baseCost: 4000, growth: 1, maxLevel: 1 },
    waterTank: { baseCost: 3500, growth: 1, maxLevel: 1 },
    /** Speed added per Engine level, as totals: 1.5 → 2 → 2.5 → 3 → 4 plots/s. */
    tractorEngine: { baseCost: 2000, growth: 1.6, maxLevel: 4, speedByLevel: [0.5, 1, 1.5, 2.5] },
    channels: { baseCost: 2500, growth: 1.8, maxLevel: 4 },
    scarecrows: { baseCost: 1500, growth: 2.5, maxLevel: 3 },
  },
  /** §4.4 v1.2 tuning lever: uniform multiplier on every upgrade's base cost (allowed range 0.5–2). */
  upgradeCostMultiplier: 0.8,

  /** §4.7 Automation II tuning. */
  automation2: {
    scarecrowRadius: 2,
    scarecrowSpeedup: 1.5,
    cropDusterGrowth: 0.25,
    /** Crop-Duster Plane interval (s) by node level 1 / 2 / 3. */
    cropDusterIntervals: [30, 20, 10],
    combineRows: 3,
  },

  /** §4.4 teaser reveal conditions (used from M2). */
  unlocks: {
    tractorFieldSizeLevel: 3, // 6×6
    channelsFieldSizeLevel: 2, // 5×5 (+ ≥ 1 sprinkler bought)
    sprinklersRunCoins: 100,
    farmhandsFieldSizeLevel: 2,
  },

  /** §4.5 automation (M2). */
  automation: {
    sprinklerRadius: 1,
    farmhandInterval: 2.0,
  },

  /** §6.3 Ring 2 systems (M5). */
  ring2: {
    batteryPer1000: 0.01,
    batteryCap: 2.0,
    cloneIntervalSec: 10,
    fryValueMult: 3,
  },

  /** §5.1 prestige (M3). */
  prestige: {
    /** §5.1 v0.8: run coins needed to Retire (was 10K). Retire also needs a gain of ≥ 1 ✨. */
    retireMinRunCoins: 50_000,
    gsDivisor: 1000,
  },

  /** §12.2 saves. */
  save: {
    autosaveSeconds: 10, // §12.5 (v0.3)
  },

  /** §10.1 art: true = pixel-art sprites (48×48 sources, nearest-neighbour scaling, no blur). */
  art: {
    pixelArt: false as boolean,
  },

  /** §3.4 juice. */
  juice: {
    maxAnimMs: 300,
    /** §3.4 v0.9: harvest floaters within this window merge into one. */
    floaterMergeMs: 250,
  },
} as const;

export type BrushSize = (typeof BALANCE.brushSizes)[number];
