// Player actions (§3.4, §4.3, §4.4). Pure functions over Game; no DOM/Pixi.
import { BALANCE } from '../data/balance';
import { UPGRADE_BY_ID } from '../data/upgrades';
import { VARIETIES, type VarietyId } from '../data/varieties';
import { brushRect, getPlot, isReady, key } from './field';
import { refreshStats, type Game } from './game';
import { num, numMax, type Num, ZERO } from './num';
import type { Action, Plot, Settings, Tool, UpgradeId } from './types';

// ───────────────────────── Field actions ─────────────────────────

/** §3.2: what the Auto tool does on this plot. null = nothing. */
export function autoActionFor(p: Plot | undefined): Action | null {
  if (!p) return null;
  switch (p.kind) {
    case 'soil':
      return 'plant';
    case 'rock':
      return 'harvest'; // clearing rocks is part of Harvest (GDD v0.2 §3.2a)
    case 'crop':
      if (p.progress >= 1) return 'harvest';
      return p.watered ? null : 'water';
  }
}

/** Resolve the locked action for a drag that starts on (x, y) with the given tool. */
export function resolveAction(g: Game, tool: Tool, x: number, y: number): Action | null {
  if (tool !== 'auto') return tool;
  return autoActionFor(getPlot(g.state.field, x, y));
}

export function brushLevelFor(g: Game, action: Action): number {
  switch (action) {
    case 'plant':
      return g.stats.plantBrush;
    case 'water':
      return g.stats.waterBrush;
    case 'harvest':
      return g.stats.harvestBrush;
  }
}

export function potatoesOf(g: Game, v: VarietyId): Num {
  return g.state.potatoes[v];
}

/** Harvest amount for a plot (fractional allowed; inventory displays floor). */
export function harvestYield(g: Game, p: Extract<Plot, { kind: 'crop' }>): number {
  const v = VARIETIES[p.variety];
  const fertile = p.fertile ? BALANCE.terrain.fertileYieldMult : 1;
  return g.stats.yieldPerHarvest * g.stats.yieldMult * v.yieldMult * fertile;
}

function plantOne(g: Game, x: number, y: number): 'ok' | 'skip' | 'no_seed' {
  const k = key(x, y);
  const p = g.state.field.plots[k];
  if (!p || p.kind !== 'soil') return 'skip';
  const v = g.state.selectedVariety;
  if (g.state.potatoes[v].lt(1)) return 'no_seed';
  g.state.potatoes[v] = g.state.potatoes[v].sub(1);
  g.state.field.plots[k] = { kind: 'crop', fertile: p.fertile, variety: v, progress: 0, watered: false, lastVariety: p.lastVariety };
  g.events.push({ type: 'plant', x, y, variety: v });
  return 'ok';
}

function waterOne(g: Game, x: number, y: number): boolean {
  const p = getPlot(g.state.field, x, y);
  if (!p || p.kind !== 'crop' || p.watered || p.progress >= 1) return false;
  p.watered = true;
  g.events.push({ type: 'water', x, y });
  return true;
}

function harvestOne(g: Game, x: number, y: number): boolean {
  const k = key(x, y);
  const p = g.state.field.plots[k];
  if (!p) return false;
  if (p.kind === 'rock') {
    p.hits += 1;
    const cleared = p.hits >= g.stats.rockHitsToClear;
    if (cleared) g.state.field.plots[k] = { kind: 'soil', fertile: p.fertile, lastVariety: null };
    g.events.push({ type: 'rock_hit', x, y, cleared });
    return true;
  }
  if (p.kind !== 'crop' || !isReady(p)) return false;
  const amount = harvestYield(g, p);
  const n = num(amount);
  g.state.potatoes[p.variety] = g.state.potatoes[p.variety].add(n);
  g.state.run.potatoesHarvested = g.state.run.potatoesHarvested.add(n);
  g.state.lifetime.potatoesHarvested = g.state.lifetime.potatoesHarvested.add(n);
  g.state.field.plots[k] = { kind: 'soil', fertile: p.fertile, lastVariety: p.variety };
  g.events.push({ type: 'harvest', x, y, variety: p.variety, amount });
  return true;
}

/**
 * Apply an action with its brush centred on (cx, cy).
 * `visited` holds plot keys already affected during the current drag (each plot at most once per drag).
 * Returns the number of plots affected.
 */
export function applyAction(g: Game, action: Action, cx: number, cy: number, visited?: Set<string>): number {
  const r = brushRect(g.state.field, brushLevelFor(g, action), cx, cy);
  let count = 0;
  let outOfSeed = false;
  for (let y = r.y0; y <= r.y1; y++) {
    for (let x = r.x0; x <= r.x1; x++) {
      const k = key(x, y);
      if (visited?.has(k)) continue;
      let affected = false;
      if (action === 'plant') {
        if (outOfSeed) continue;
        const res = plantOne(g, x, y);
        if (res === 'no_seed') {
          outOfSeed = true;
          continue;
        }
        affected = res === 'ok';
      } else if (action === 'water') affected = waterOne(g, x, y);
      else affected = harvestOne(g, x, y);
      if (affected) {
        count++;
        visited?.add(k);
      }
    }
  }
  if (outOfSeed) g.events.push({ type: 'out_of_seed' });
  return count;
}

// ───────────────────────── Market (§4.3) ─────────────────────────

export function sellPrice(g: Game, v: VarietyId): number {
  return BALANCE.market.baseSellPrice * VARIETIES[v].sellMult * g.stats.sellPriceMult;
}

/** How many whole potatoes "Sell All" would sell (respects Seed Reserve). */
export function sellableAboveReserve(g: Game, v: VarietyId): Num {
  return numMax(ZERO, g.state.potatoes[v].floor().sub(g.state.seedReserve));
}

/** Sell N whole potatoes (Sell 1 / Sell 10 ignore the reserve, GDD v0.2), or 'all' above the reserve. */
export function sell(g: Game, v: VarietyId, amount: number | 'all'): Num {
  const have = g.state.potatoes[v].floor();
  let n: Num = amount === 'all' ? sellableAboveReserve(g, v) : num(Math.floor(amount));
  if (n.gt(have)) n = have;
  if (n.lte(0)) return ZERO;
  const coins = n.mul(sellPrice(g, v));
  g.state.potatoes[v] = g.state.potatoes[v].sub(n);
  g.state.coins = g.state.coins.add(coins);
  g.state.run.coinsEarned = g.state.run.coinsEarned.add(coins);
  g.state.lifetime.coinsEarned = g.state.lifetime.coinsEarned.add(coins);
  g.events.push({ type: 'sell', variety: v, amount: n, coins });
  return n;
}

export function seedCost(g: Game, v: VarietyId): number {
  return VARIETIES[v].seedCost ?? g.stats.seedPotatoCost;
}

/** Buy up to `count` seed potatoes (as many as affordable). Returns how many were bought. */
export function buySeeds(g: Game, v: VarietyId, count: number): number {
  if (!g.state.unlockedVarieties.includes(v)) return 0;
  const cost = seedCost(g, v);
  const affordable = Math.floor(g.state.coins.div(cost).toNumber());
  const n = Math.max(0, Math.min(count, affordable));
  if (n <= 0) return 0;
  g.state.coins = g.state.coins.sub(num(cost).mul(n));
  g.state.potatoes[v] = g.state.potatoes[v].add(n);
  g.events.push({ type: 'buy', what: 'seed' });
  return n;
}

export function setSeedReserve(g: Game, n: number): void {
  g.state.seedReserve = Math.max(0, Math.floor(n));
}

export function updateSettings(g: Game, patch: Partial<Settings>): void {
  g.state.settings = { ...g.state.settings, ...patch };
}

export function selectTool(g: Game, t: Tool): void {
  g.state.tool = t;
}

export function selectVariety(g: Game, v: VarietyId): void {
  if (g.state.unlockedVarieties.includes(v)) g.state.selectedVariety = v;
}

// ───────────────────────── Upgrades (§4.4) ─────────────────────────

export function upgradeCost(id: UpgradeId, level: number): Num {
  const u = UPGRADE_BY_ID[id];
  return num(u.growth).pow(level).mul(u.baseCost).ceil();
}

export function upgradeMaxLevel(g: Game, id: UpgradeId): number {
  return UPGRADE_BY_ID[id].maxLevel(g.stats);
}

export type UpgradeStatus = 'hidden' | 'locked' | 'maxed' | 'unaffordable' | 'buyable';

export function upgradeStatus(g: Game, id: UpgradeId): UpgradeStatus {
  const u = UPGRADE_BY_ID[id];
  if (u.notYetImplemented || !u.isRevealed(g.state)) return 'locked';
  const lvl = g.state.upgrades[id];
  if (lvl >= upgradeMaxLevel(g, id)) return 'maxed';
  return g.state.coins.gte(upgradeCost(id, lvl)) ? 'buyable' : 'unaffordable';
}

export function buyUpgrade(g: Game, id: UpgradeId): boolean {
  if (upgradeStatus(g, id) !== 'buyable') return false;
  const lvl = g.state.upgrades[id];
  g.state.coins = g.state.coins.sub(upgradeCost(id, lvl));
  g.state.upgrades[id] = lvl + 1;
  refreshStats(g);
  g.events.push({ type: 'buy', what: id, level: lvl + 1 });
  return true;
}
