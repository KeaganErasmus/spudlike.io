// Debug-only actions (§12.4). Used by the dev panel and tests.
import { DEFAULT_VARIETY } from '../data/varieties';
import type { Game } from './game';
import { num } from './num';

export function debugAddCoins(g: Game, n: number): void {
  g.state.coins = g.state.coins.add(num(n));
}
/** Earn coins as if from sales (counts toward run coins earned, so Retire can be tested). */
export function debugEarnCoins(g: Game, n: number): void {
  const c = num(n);
  g.state.coins = g.state.coins.add(c);
  g.state.run.coinsEarned = g.state.run.coinsEarned.add(c);
  g.state.lifetime.coinsEarned = g.state.lifetime.coinsEarned.add(c);
}
export function debugAddPotatoes(g: Game, n: number): void {
  const v = g.state.selectedVariety ?? DEFAULT_VARIETY;
  g.state.potatoes[v] = g.state.potatoes[v].add(num(n));
}
export function debugAddGoldenSpuds(g: Game, n: number): void {
  g.state.goldenSpuds = g.state.goldenSpuds.add(num(n));
}
export function debugReadyAll(g: Game): void {
  for (const k in g.state.field.plots) {
    const p = g.state.field.plots[k];
    if (p.kind === 'crop') p.progress = 1;
  }
}
