// §4.6 rolling 10 s rates (potatoes/sec, coins/sec) and best-rate tracking for run stats (§5.1a).
import type { GameState } from './types';

export const RATE_WINDOW_SECONDS = 10;

/** Record earnings as they happen (harvest, sell, auto-sell). Plain numbers are fine for display rates. */
export function recordEarnings(state: GameState, coins: number, potatoes: number): void {
  const r = state.run.rates;
  if (Number.isFinite(coins)) r.curCoins += coins;
  if (Number.isFinite(potatoes)) r.curPotatoes += potatoes;
}

/** Advance the rate window; closes one-second buckets. */
export function tickRates(state: GameState, dt: number): void {
  const r = state.run.rates;
  r.acc += dt;
  while (r.acc >= 1) {
    r.acc -= 1;
    r.coins.push(r.curCoins);
    r.potatoes.push(r.curPotatoes);
    // Coarse fast-forward steps (dt > 1) put everything in the first bucket; that's fine for an average.
    r.curCoins = 0;
    r.curPotatoes = 0;
    if (r.coins.length > RATE_WINDOW_SECONDS) r.coins.shift();
    if (r.potatoes.length > RATE_WINDOW_SECONDS) r.potatoes.shift();
    const { coinsPerSec, potatoesPerSec } = currentRates(state);
    if (r.coins.length >= RATE_WINDOW_SECONDS) {
      state.run.bestCoinsPerSec = Math.max(state.run.bestCoinsPerSec, coinsPerSec);
      state.run.bestPotatoesPerSec = Math.max(state.run.bestPotatoesPerSec, potatoesPerSec);
      state.lifetime.bestCoinsPerSec = Math.max(state.lifetime.bestCoinsPerSec, coinsPerSec);
      state.lifetime.bestPotatoesPerSec = Math.max(state.lifetime.bestPotatoesPerSec, potatoesPerSec);
    }
  }
}

export function currentRates(state: GameState): { coinsPerSec: number; potatoesPerSec: number } {
  const r = state.run.rates;
  const n = Math.max(1, r.coins.length);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  return { coinsPerSec: sum(r.coins) / n, potatoesPerSec: sum(r.potatoes) / n };
}
