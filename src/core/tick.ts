// Fixed-step simulation tick (§12.2). dt is in seconds.
import { VARIETIES, VARIETY_IDS } from '../data/varieties';
import { DEFAULT_VARIETY } from '../data/varieties';
import type { Game } from './game';
import { ONE } from './num';

export function tick(g: Game, dt: number): void {
  const s = g.state;
  s.run.timePlayed += dt;
  s.lifetime.timePlayed += dt;

  // §3.3 growth
  let anyPlanted = false;
  for (const k in s.field.plots) {
    const p = s.field.plots[k];
    if (p.kind !== 'crop') continue;
    anyPlanted = true;
    if (p.progress >= 1) continue;
    const growTime = g.stats.growTime * VARIETIES[p.variety].growTimeMult;
    const speed = p.watered ? 1 : g.stats.dryGrowthMultiplier;
    const next = p.progress + (dt * speed) / growTime;
    // Snap tiny float error so a 12 s crop is Ready after exactly 12 s of ticks.
    p.progress = next >= 1 - 1e-9 ? 1 : next;
  }

  // §3.5 Grandma: no whole potatoes, nothing planted, can't afford a seed potato.
  if (!anyPlanted && s.coins.lt(g.stats.seedPotatoCost) && VARIETY_IDS.every((v) => s.potatoes[v].lt(1))) {
    s.potatoes[DEFAULT_VARIETY] = s.potatoes[DEFAULT_VARIETY].add(ONE);
    g.events.push({ type: 'grandma' });
  }
}

/** Advance by `seconds` using coarse steps (debug skip; later offline progress). */
export function fastForward(g: Game, seconds: number, step = 1): void {
  let left = seconds;
  while (left > 0) {
    const dt = Math.min(step, left);
    tick(g, dt);
    left -= dt;
  }
}
