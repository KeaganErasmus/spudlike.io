// §12.3 stat system: base → all `add` effects → all `mul` effects.
// Sources so far: run upgrades. Later: skill tree, variety, almanac, trinkets, events.
import { BALANCE } from '../data/balance';
import { UPGRADES } from '../data/upgrades';
import type { Effect, GameState, StatId, Stats, UpgradeId } from './types';

export function baseStats(): Stats {
  return {
    fieldSize: BALANCE.start.fieldSize,
    fieldSizeMax: BALANCE.field.baseMaxSize,
    plantBrush: 0,
    waterBrush: 0,
    harvestBrush: 0,
    yieldPerHarvest: BALANCE.harvest.baseYield,
    yieldMult: 1,
    growTime: BALANCE.growth.baseGrowTime,
    dryGrowthMultiplier: BALANCE.growth.dryGrowthMultiplier,
    sellPriceMult: 1,
    seedPotatoCost: BALANCE.market.seedPotatoCost,
    sprinklerCount: 0,
    sprinklerRadius: BALANCE.automation.sprinklerRadius,
    farmhandCount: 0,
    farmhandInterval: BALANCE.automation.farmhandInterval,
    autoSellRate: 0,
    offlineEfficiency: 0,
    offlineCapHours: 0,
    gsGainMult: 1,
    startingCoins: BALANCE.start.coins,
    startingPotatoes: BALANCE.start.potatoes,
    trinketSlots: 0,
    rockChance: BALANCE.terrain.rockChance,
    fertileChance: BALANCE.terrain.fertileChance,
    rockHitsToClear: BALANCE.terrain.rockHitsToClear,
  };
}

/** A list of (effect, times) pairs from every source. */
type Source = { effect: Effect; times: number };

function upgradeSources(levels: Record<UpgradeId, number>): Source[] {
  const out: Source[] = [];
  for (const u of UPGRADES) {
    const lvl = levels[u.id] ?? 0;
    if (lvl <= 0) continue;
    for (const effect of u.effects) out.push({ effect, times: lvl });
  }
  return out;
}

export function applySources(sources: Source[]): Stats {
  const stats = baseStats();
  for (const { effect, times } of sources) {
    if (effect.kind === 'stat' && effect.op === 'add') stats[effect.stat] += effect.value * times;
  }
  for (const { effect, times } of sources) {
    if (effect.kind === 'stat' && effect.op === 'mul') stats[effect.stat] *= Math.pow(effect.value, times);
  }
  return stats;
}

/** Rules that can't be expressed as plain add/mul. Keep this list short. */
function derivedRules(stats: Stats, levels: Record<UpgradeId, number>): void {
  // §3.2a (GDD v0.2): Hoe level >= 1 clears rocks in one hit.
  if ((levels.hoe ?? 0) >= BALANCE.terrain.hoeLevelForOneHitRock) stats.rockHitsToClear = 1;
  stats.growTime = Math.max(BALANCE.growth.minGrowTime, stats.growTime);
  stats.fieldSize = Math.min(stats.fieldSize, stats.fieldSizeMax);
}

/** Compute stats for the given upgrade levels (lets the UI preview "next level"). `_state` will supply skill tree / almanac sources from M3. */
export function computeStatsFor(_state: GameState, levels: Record<UpgradeId, number>): Stats {
  const stats = applySources(upgradeSources(levels));
  derivedRules(stats, levels);
  return stats;
}

export function computeStats(state: GameState): Stats {
  return computeStatsFor(state, state.upgrades);
}

export const STAT_IDS = Object.keys(baseStats()) as StatId[];
