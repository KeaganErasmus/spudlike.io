// §4.5 automation inside a run: Sprinklers, Farmhands, Auto-Sell. Pure and deterministic.
import { VARIETY_IDS, type VarietyId } from '../data/varieties';
import { BALANCE } from '../data/balance';
import { scarecrowNear } from './automation2';
import { getPlot, inField, isReady, key } from './field';
import type { Game } from './game';
import { num } from './num';
import { recordEarnings } from './rates';
import { unlockedFeatures } from './skills';
import { applyAction, sellPrice } from './actions';
import type { Action, GameState, Plot } from './types';

// ───────────────────────── Sprinklers ─────────────────────────

export function placedSprinklers(state: GameState): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const k in state.field.plots) {
    if (state.field.plots[k].kind === 'sprinkler') {
      const [x, y] = k.split(',').map(Number);
      out.push([x, y]);
    }
  }
  return out;
}

/** Sprinklers owned but not yet placed. */
export function sprinklersInHand(g: Game): number {
  return Math.max(0, Math.floor(g.stats.sprinklerCount) - placedSprinklers(g.state).length);
}

/** Is (x, y) inside the square of any sprinkler (radius = sprinklerRadius, 1 → 3×3)? */
export function coveredBySprinkler(g: Game, x: number, y: number): boolean {
  const r = Math.floor(g.stats.sprinklerRadius);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (getPlot(g.state.field, x + dx, y + dy)?.kind === 'sprinkler') return true;
    }
  return false;
}

const canHoldSprinkler = (p: Plot | undefined): boolean => p?.kind === 'soil';

export function placeSprinkler(g: Game, x: number, y: number): boolean {
  if (sprinklersInHand(g) <= 0) return false;
  const k = key(x, y);
  const p = g.state.field.plots[k];
  if (!canHoldSprinkler(p)) return false;
  g.state.field.plots[k] = { kind: 'sprinkler', fertile: p.fertile };
  waterAroundSprinklers(g);
  g.events.push({ type: 'sprinkler_placed', x, y });
  g.events.push({ type: 'farm_action', source: 'player', count: 1 });
  return true;
}

/** Drag a sprinkler to another empty soil plot (§4.5). */
export function moveSprinkler(g: Game, fromX: number, fromY: number, toX: number, toY: number): boolean {
  const fk = key(fromX, fromY);
  const tk = key(toX, toY);
  const from = g.state.field.plots[fk];
  const to = g.state.field.plots[tk];
  if (from?.kind !== 'sprinkler' || !canHoldSprinkler(to) || fk === tk) return false;
  g.state.field.plots[fk] = { kind: 'soil', fertile: from.fertile, lastVariety: null };
  g.state.field.plots[tk] = { kind: 'sprinkler', fertile: to.fertile };
  waterAroundSprinklers(g);
  g.events.push({ type: 'sprinkler_placed', x: toX, y: toY });
  g.events.push({ type: 'farm_action', source: 'player', count: 1 });
  return true;
}

/** Water every planted, unwatered, not-ready crop next to a sprinkler. */
export function waterAroundSprinklers(g: Game): void {
  const r = Math.floor(g.stats.sprinklerRadius);
  for (const [sx, sy] of placedSprinklers(g.state)) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const p = getPlot(g.state.field, sx + dx, sy + dy);
        if (p?.kind === 'crop' && !p.watered && p.progress < 1) p.watered = true;
      }
  }
}

// ───────────────────────── Farmhands ─────────────────────────

/** Keep the farmhand list in step with the farmhandCount stat; new hands start at the field centre. */
export function syncFarmhands(g: Game): void {
  const want = Math.max(0, Math.floor(g.stats.farmhandCount));
  const f = g.state.field;
  while (g.state.farmhands.length < want) {
    g.state.farmhands.push({
      x: f.minX + Math.floor(f.size / 2),
      y: f.minY + Math.floor(f.size / 2),
      timer: g.stats.farmhandInterval,
    });
  }
  if (g.state.farmhands.length > want) g.state.farmhands.length = want;
}

/** §4.5 priority: Harvest Ready > Water Dry > Plant Soil (planting only while potatoes > Seed Reserve). Nearest plot wins. */
export function farmhandTarget(g: Game, fx: number, fy: number): { x: number; y: number; action: Action } | null {
  const s = g.state;
  const v: VarietyId = s.selectedVariety;
  const canPlant = s.potatoes[v].floor().gt(s.seedReserve[v] ?? 0);
  let best: { x: number; y: number; action: Action; prio: number; dist: number } | null = null;
  const f = s.field;
  for (let y = f.minY; y < f.minY + f.size; y++) {
    for (let x = f.minX; x < f.minX + f.size; x++) {
      const p = f.plots[key(x, y)];
      let action: Action | null = null;
      let prio = 0;
      if (p.kind === 'crop' && isReady(p)) {
        action = 'harvest';
        prio = 3;
      } else if (p.kind === 'crop' && !p.watered) {
        action = 'water';
        prio = 2;
      } else if (p.kind === 'soil' && canPlant) {
        action = 'plant';
        prio = 1;
      }
      if (!action) continue;
      const dist = Math.abs(x - fx) + Math.abs(y - fy);
      if (!best || prio > best.prio || (prio === best.prio && dist < best.dist)) best = { x, y, action, prio, dist };
    }
  }
  return best ? { x: best.x, y: best.y, action: best.action } : null;
}

/** Farmhands act on exactly one plot: a 1×1 brush (level 0). */
function actOnPlot(g: Game, action: Action, x: number, y: number): void {
  applyAction(g, action, x, y, undefined, 0, 'auto');
}

const MAX_ACTIONS_PER_TICK = 1000;

export function tickFarmhands(g: Game, dt: number): void {
  syncFarmhands(g);
  const interval = Math.max(0.05, g.stats.farmhandInterval);
  g.state.farmhands.forEach((fh, index) => {
    fh.timer -= dt;
    let n = 0;
    while (fh.timer <= 0 && n++ < MAX_ACTIONS_PER_TICK) {
      const t = farmhandTarget(g, fh.x, fh.y);
      if (!t) {
        fh.timer = Math.max(fh.timer + interval, 0); // idle: try again next interval
        break;
      }
      // §4.7.3: a target within a Scarecrow Foreman's aura is worked 50% faster (auras don't stack).
      fh.timer += scarecrowNear(g, t.x, t.y) ? interval / BALANCE.automation2.scarecrowSpeedup : interval;
      actOnPlot(g, t.action, t.x, t.y);
      if (inField(g.state.field, t.x, t.y)) {
        fh.x = t.x;
        fh.y = t.y;
      }
      g.events.push({ type: 'farmhand_act', index, x: t.x, y: t.y, action: t.action });
    }
  });
}

// ───────────────────────── Auto-Sell ─────────────────────────

/** Every second, sell autoSellRate of potatoes above the Seed Reserve, per variety (§4.5). */
export function tickAutoSell(g: Game, dt: number): void {
  if (!unlockedFeatures(g.state).has('autoSell') || g.stats.autoSellRate <= 0) return;
  const run = g.state.run;
  run.autoSellAcc += dt;
  if (run.autoSellAcc < 1) return;
  const seconds = Math.floor(run.autoSellAcc);
  run.autoSellAcc -= seconds;
  // Coarse steps: compound the per-second rate over the elapsed whole seconds.
  const frac = 1 - Math.pow(1 - Math.min(1, g.stats.autoSellRate), seconds);
  let total = num(0);
  for (const v of VARIETY_IDS) {
    const above = g.state.potatoes[v].sub(g.state.seedReserve[v] ?? 0);
    if (above.lte(0)) continue;
    const amount = above.mul(frac);
    const coins = amount.mul(sellPrice(g, v));
    g.state.potatoes[v] = g.state.potatoes[v].sub(amount);
    g.state.coins = g.state.coins.add(coins);
    run.coinsEarned = run.coinsEarned.add(coins);
    g.state.lifetime.coinsEarned = g.state.lifetime.coinsEarned.add(coins);
    total = total.add(coins);
  }
  if (total.gt(0)) {
    recordEarnings(g.state, total.toNumber(), 0);
    g.events.push({ type: 'auto_sell', coins: total });
  }
}

