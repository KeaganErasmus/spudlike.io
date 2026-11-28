// §5.1 / §5.1a Retire (Layer 1 prestige).
import { BALANCE } from '../data/balance';
import { emptyPotatoes, refreshStats, startRun, type Game } from './game';
import { num, type Num, ZERO } from './num';
import { nextRandom } from './rng';

export interface RetirePreview {
  /** Retire allowed: run coins ≥ threshold, gain ≥ 1 ✨, and we're farming. */
  available: boolean;
  /** Progress toward the run-coin threshold (0..1). */
  progress: number;
  /** Run coins have reached the threshold (the gain may still be 0). */
  thresholdMet: boolean;
  gs: Num;
  /** Exact gain before flooring (includes the carried fraction). */
  raw: number;
  /** Run coins at which the next ✨ is earned. */
  nextAt: Num;
}

/** All coins earned in previous runs (L_before, §5.1 v0.8). */
export function coinsBeforeThisRun(g: Game): Num {
  const s = g.state;
  const l = s.lifetime.coinsEarned.sub(s.run.coinsEarned);
  return l.lt(0) ? ZERO : l;
}

/** rawGain = (sqrt(L_after/1000) − sqrt(L_before/1000)) × gsGainMult + gsFraction (§5.1 v0.8). */
export function rawGsGain(lBefore: Num, runCoins: Num, gsMult: number, fraction: number): number {
  const d = BALANCE.prestige.gsDivisor;
  const after = lBefore.add(runCoins).div(d).sqrt();
  const before = lBefore.div(d).sqrt();
  return after.sub(before).mul(gsMult).toNumber() + fraction;
}

/** Run coins needed so that rawGain reaches `target`. */
function runCoinsForRaw(lBefore: Num, target: number, gsMult: number, fraction: number): Num {
  const d = BALANCE.prestige.gsDivisor;
  const need = Math.max(0, (target - fraction) / gsMult);
  const sqrtAfter = lBefore.div(d).sqrt().add(need);
  return sqrtAfter.pow(2).mul(d).sub(lBefore).ceil();
}

export function retirePreview(g: Game): RetirePreview {
  const s = g.state;
  const earned = s.run.coinsEarned;
  const min = BALANCE.prestige.retireMinRunCoins;
  const lBefore = coinsBeforeThisRun(g);
  const mult = g.stats.gsGainMult;
  const raw = rawGsGain(lBefore, earned, mult, s.gsFraction);
  const gs = num(Math.max(0, Math.floor(raw + 1e-9)));
  // Next ✨: the run-coin total where floor(raw) ticks up. Nudge past float rounding at the boundary.
  let nextAt = runCoinsForRaw(lBefore, gs.toNumber() + 1, mult, s.gsFraction);
  for (let i = 0; i < 4 && rawGsGain(lBefore, nextAt, mult, s.gsFraction) < gs.toNumber() + 1 - 1e-9; i++) nextAt = nextAt.mul(1.000001).add(1).ceil();
  const thresholdMet = earned.gte(min);
  return {
    available: s.phase === 'farming' && thresholdMet && gs.gte(1),
    progress: Math.min(1, earned.div(min).toNumber()),
    thresholdMet,
    gs,
    raw,
    nextAt,
  };
}

export function retire(g: Game): Num {
  const s = g.state;
  const p = retirePreview(g);
  if (!p.available) return ZERO;
  s.goldenSpuds = s.goldenSpuds.add(p.gs);
  s.gsFraction = Math.min(0.999999, Math.max(0, p.raw - p.gs.toNumber()));
  s.lifetime.retirements += 1;
  s.lastRetirement = {
    farmNumber: s.lifetime.retirements,
    timePlayed: s.run.timePlayed,
    potatoesHarvested: s.run.potatoesHarvested,
    coinsEarned: s.run.coinsEarned,
    bestCoinsPerSec: s.run.bestCoinsPerSec,
    runSeed: s.runSeed,
    gsGained: p.gs,
  };
  s.phase = 'betweenRuns';
  s.coins = ZERO;
  s.potatoes = emptyPotatoes();
  s.run.coinNodes = {};
  s.farmhands = [];
  refreshStats(g);
  g.events.push({ type: 'retire', gs: p.gs });
  return p.gs;
}

/** §5.1a step 5: Start New Farm. The new seed comes from the RNG so the whole history stays deterministic. */
export function startNewFarm(g: Game): boolean {
  if (g.state.phase !== 'betweenRuns') return false;
  const seed = Math.floor(nextRandom(g.state) * 0xffffffff) >>> 0;
  startRun(g.state, seed);
  refreshStats(g);
  g.events.push({ type: 'new_farm', farmNumber: g.state.lifetime.retirements + 1 });
  return true;
}

export const farmNumber = (g: Game): number => g.state.lifetime.retirements + 1;
