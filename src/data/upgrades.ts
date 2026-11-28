// §4.4 Run upgrades as data. Costs and effects come from balance.ts.
import { BALANCE } from './balance';
import type { Effect, Stats, UpgradeId, GameState } from '../core/types';

const U = BALANCE.upgrades;

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  /** One-line description shown on the card. */
  desc: string;
  baseCost: number;
  growth: number;
  /** Max level; may depend on stats (e.g. Field Size depends on fieldSizeMax). */
  maxLevel: (stats: Stats) => number;
  /** Effects applied once per level. */
  effects: Effect[];
  /** Short text for the effect at the given stats (used for "current → next"). */
  show: (stats: Stats) => string;
  /** Teaser (shown as "???") until this returns true. */
  isRevealed: (state: GameState) => boolean;
  /** Not buildable yet in this milestone (shown as a teaser regardless). */
  notYetImplemented?: boolean;
}

const brushLabel = (level: number): string => {
  const sizes = BALANCE.brushSizes;
  const s = sizes[Math.min(Math.max(0, Math.floor(level)), sizes.length - 1)];
  return s === 'field' ? 'whole field' : `${s}×${s}`;
};

const pct = (mult: number): string => `×${mult.toFixed(2)}`;
const always = () => true;

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'fieldSize',
    name: 'Field Size',
    desc: 'More dirt. More potatoes.',
    baseCost: U.fieldSize.baseCost,
    growth: U.fieldSize.growth,
    maxLevel: (s) => Math.max(0, s.fieldSizeMax - BALANCE.start.fieldSize),
    effects: [{ kind: 'stat', stat: 'fieldSize', op: 'add', value: 1 }],
    show: (s) => `${s.fieldSize}×${s.fieldSize}`,
    isRevealed: always,
  },
  {
    id: 'wateringCan',
    name: 'Watering Can',
    desc: 'Bigger water brush.',
    baseCost: U.wateringCan.baseCost,
    growth: U.wateringCan.growth,
    maxLevel: () => U.wateringCan.maxLevel,
    effects: [{ kind: 'stat', stat: 'waterBrush', op: 'add', value: 1 }],
    show: (s) => brushLabel(s.waterBrush),
    isRevealed: always,
  },
  {
    id: 'seedBag',
    name: 'Seed Bag',
    desc: 'Bigger planting brush.',
    baseCost: U.seedBag.baseCost,
    growth: U.seedBag.growth,
    maxLevel: () => U.seedBag.maxLevel,
    effects: [{ kind: 'stat', stat: 'plantBrush', op: 'add', value: 1 }],
    show: (s) => brushLabel(s.plantBrush),
    isRevealed: always,
  },
  {
    id: 'hoe',
    name: 'Hoe',
    desc: 'Bigger harvest brush. Smashes rocks in one swing.',
    baseCost: U.hoe.baseCost,
    growth: U.hoe.growth,
    maxLevel: () => U.hoe.maxLevel,
    effects: [
      { kind: 'stat', stat: 'harvestBrush', op: 'add', value: 1 },
    ],
    show: (s) => `${brushLabel(s.harvestBrush)}, rocks: ${s.rockHitsToClear} hit${s.rockHitsToClear === 1 ? '' : 's'}`,
    isRevealed: always,
  },
  {
    id: 'fertilizer',
    name: 'Fertilizer',
    desc: '+1 potato per harvest.',
    baseCost: U.fertilizer.baseCost,
    growth: U.fertilizer.growth,
    maxLevel: () => U.fertilizer.maxLevel,
    effects: [{ kind: 'stat', stat: 'yieldPerHarvest', op: 'add', value: U.fertilizer.yieldAdd }],
    show: (s) => `${s.yieldPerHarvest} per harvest`,
    isRevealed: always,
  },
  {
    id: 'tilledSoil',
    name: 'Tilled Soil',
    desc: 'Crops grow faster.',
    baseCost: U.tilledSoil.baseCost,
    growth: U.tilledSoil.growth,
    maxLevel: () => U.tilledSoil.maxLevel,
    effects: [{ kind: 'stat', stat: 'growTime', op: 'mul', value: U.tilledSoil.growTimeMul }],
    show: (s) => `${s.growTime.toFixed(1)} s grow time`,
    isRevealed: always,
  },
  {
    id: 'marketStall',
    name: 'Market Stall',
    desc: 'Potatoes sell for more.',
    baseCost: U.marketStall.baseCost,
    growth: U.marketStall.growth,
    maxLevel: () => U.marketStall.maxLevel,
    effects: [{ kind: 'stat', stat: 'sellPriceMult', op: 'mul', value: U.marketStall.sellPriceMul }],
    show: (s) => `${pct(s.sellPriceMult)} sell price`,
    isRevealed: always,
  },
  {
    id: 'sprinklers',
    name: 'Sprinklers',
    desc: 'Place a sprinkler that waters its neighbours.',
    baseCost: U.sprinklers.baseCost,
    growth: U.sprinklers.growth,
    maxLevel: () => U.sprinklers.maxLevel,
    effects: [{ kind: 'stat', stat: 'sprinklerCount', op: 'add', value: 1 }],
    show: (s) => `${s.sprinklerCount} sprinklers`,
    isRevealed: (st) => st.run.coinsEarned.gte(BALANCE.unlocks.sprinklersRunCoins),
  },
  {
    id: 'farmhands',
    name: 'Farmhands',
    desc: 'A helper who plants, waters and harvests.',
    baseCost: U.farmhands.baseCost,
    growth: U.farmhands.growth,
    maxLevel: () => U.farmhands.maxLevel,
    effects: [{ kind: 'stat', stat: 'farmhandCount', op: 'add', value: 1 }],
    show: (s) => `${s.farmhandCount} farmhands`,
    isRevealed: (st) => st.upgrades.fieldSize >= BALANCE.unlocks.farmhandsFieldSizeLevel,
  },
  // ───────────── §4.7 Automation II ─────────────
  {
    id: 'tractor',
    name: 'Tractor',
    desc: 'Drives up and down the rows, harvesting as it goes.',
    baseCost: U.tractor.baseCost,
    growth: U.tractor.growth,
    maxLevel: () => U.tractor.maxLevel,
    effects: [{ kind: 'stat', stat: 'tractorSpeed', op: 'add', value: U.tractor.speed }],
    show: (s) => (s.tractorSpeed > 0 ? `${s.tractorSpeed} plots/s` : 'no tractor'),
    isRevealed: (st) => st.upgrades.fieldSize >= BALANCE.unlocks.tractorFieldSizeLevel,
  },
  {
    id: 'seeder',
    name: 'Seeder',
    desc: 'Tractor attachment: plants as it drives (above your seed reserve).',
    baseCost: U.seeder.baseCost,
    growth: U.seeder.growth,
    maxLevel: () => U.seeder.maxLevel,
    effects: [{ kind: 'stat', stat: 'tractorPlant', op: 'add', value: 1 }],
    show: (s) => (s.tractorPlant ? 'plants' : 'not fitted'),
    isRevealed: (st) => st.upgrades.tractor >= 1,
  },
  {
    id: 'waterTank',
    name: 'Water Tank',
    desc: 'Tractor attachment: waters dry crops as it drives.',
    baseCost: U.waterTank.baseCost,
    growth: U.waterTank.growth,
    maxLevel: () => U.waterTank.maxLevel,
    effects: [{ kind: 'stat', stat: 'tractorWater', op: 'add', value: 1 }],
    show: (s) => (s.tractorWater ? 'waters' : 'not fitted'),
    isRevealed: (st) => st.upgrades.tractor >= 1,
  },
  {
    id: 'tractorEngine',
    name: 'Tractor Engine',
    desc: 'A faster tractor.',
    baseCost: U.tractorEngine.baseCost,
    growth: U.tractorEngine.growth,
    maxLevel: () => U.tractorEngine.maxLevel,
    effects: [{ kind: 'stat', stat: 'tractorSpeed', op: 'add', value: 0, byLevel: [...U.tractorEngine.speedByLevel] }],
    show: (s) => `${s.tractorSpeed} plots/s`,
    isRevealed: (st) => st.upgrades.tractor >= 1,
  },
  {
    id: 'channels',
    name: 'Irrigation Channels',
    desc: 'Dig a channel along a grid line: both sides stay watered.',
    baseCost: U.channels.baseCost,
    growth: U.channels.growth,
    maxLevel: () => U.channels.maxLevel,
    effects: [{ kind: 'stat', stat: 'channelCount', op: 'add', value: 1 }],
    show: (s) => `${s.channelCount} channels`,
    isRevealed: (st) => st.upgrades.fieldSize >= BALANCE.unlocks.channelsFieldSizeLevel && st.upgrades.sprinklers >= 1,
  },
  {
    id: 'scarecrows',
    name: 'Scarecrow Foreman',
    desc: 'Farmhands work 50% faster near it.',
    baseCost: U.scarecrows.baseCost,
    growth: U.scarecrows.growth,
    maxLevel: () => U.scarecrows.maxLevel,
    effects: [{ kind: 'stat', stat: 'scarecrowCount', op: 'add', value: 1 }],
    show: (s) => `${s.scarecrowCount} scarecrows`,
    isRevealed: (st) => st.upgrades.farmhands >= 1,
  },
];

export const UPGRADE_BY_ID: Record<UpgradeId, UpgradeDef> = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<
  UpgradeId,
  UpgradeDef
>;
export const UPGRADE_IDS = UPGRADES.map((u) => u.id);
