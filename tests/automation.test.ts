import { describe, expect, it } from 'vitest';
import { createGame, newGameState, type Game } from '../src/core/game';
import { applyAction, buyUpgrade, upgradeStatus } from '../src/core/actions';
import { farmhandTarget, moveSprinkler, placeSprinkler, sprinklersInHand } from '../src/core/automation';
import { getPlot } from '../src/core/field';
import { buyNode } from '../src/core/skills';
import { num } from '../src/core/num';
import { fastForward, tick } from '../src/core/tick';
import { currentRates } from '../src/core/rates';
import { serialize } from '../src/core/save';
import type { Plot } from '../src/core/types';

function clean(seed = 3): Game {
  const g = createGame(newGameState(seed));
  for (const k in g.state.field.plots) g.state.field.plots[k] = { kind: 'soil', fertile: false, lastVariety: null };
  return g;
}
const crop = (g: Game, x: number, y: number) => getPlot(g.state.field, x, y) as Extract<Plot, { kind: 'crop' }>;

describe('Sprinklers (§4.5)', () => {
  it('teaser until 100 run coins, then buyable', () => {
    const g = clean();
    g.state.coins = num(1000);
    expect(upgradeStatus(g, 'sprinklers')).toBe('locked');
    g.state.run.coinsEarned = num(100);
    expect(upgradeStatus(g, 'sprinklers')).toBe('buyable');
    expect(buyUpgrade(g, 'sprinklers')).toBe(true);
    expect(sprinklersInHand(g)).toBe(1);
  });

  it('place on soil only; waters 3×3 neighbours the moment they are planted; plot cannot grow', () => {
    const g = clean();
    g.state.run.coinsEarned = num(100);
    g.state.coins = num(1000);
    buyUpgrade(g, 'sprinklers');
    expect(placeSprinkler(g, 1, 1)).toBe(true);
    expect(sprinklersInHand(g)).toBe(0);
    expect(placeSprinkler(g, 0, 0)).toBe(false); // none left
    applyAction(g, 'plant', 0, 0);
    expect(crop(g, 0, 0).watered).toBe(true);
    expect(applyAction(g, 'plant', 1, 1)).toBe(0); // sprinkler plot
  });

  it('waters existing crops when placed and can be moved', () => {
    const g = clean();
    g.state.run.coinsEarned = num(100);
    g.state.coins = num(1000);
    buyUpgrade(g, 'sprinklers');
    applyAction(g, 'plant', 0, 0);
    expect(crop(g, 0, 0).watered).toBe(false);
    placeSprinkler(g, 1, 0);
    expect(crop(g, 0, 0).watered).toBe(true);
    expect(moveSprinkler(g, 1, 0, 0, 0)).toBe(false); // target is a crop
    expect(moveSprinkler(g, 1, 0, 2, 2)).toBe(true);
    expect(getPlot(g.state.field, 1, 0)!.kind).toBe('soil');
    expect(getPlot(g.state.field, 2, 2)!.kind).toBe('sprinkler');
  });
});

describe('Farmhands (§4.5)', () => {
  it('priority Harvest > Water > Plant, planting only above the reserve', () => {
    const g = clean();
    g.state.potatoes.yukon = num(20);
    applyAction(g, 'plant', 0, 0);
    applyAction(g, 'plant', 2, 2);
    crop(g, 2, 2).progress = 1;
    expect(farmhandTarget(g, 0, 0)).toEqual({ x: 2, y: 2, action: 'harvest' });
    crop(g, 2, 2).progress = 0.5;
    crop(g, 2, 2).watered = true;
    expect(farmhandTarget(g, 2, 2)).toEqual({ x: 0, y: 0, action: 'water' });
    crop(g, 0, 0).watered = true;
    expect(farmhandTarget(g, 0, 0)?.action).toBe('plant');
    g.state.potatoes.yukon = num(10); // = reserve → no planting
    expect(farmhandTarget(g, 0, 0)).toBeNull();
  });

  it('act every 2 s and run a field hands-off', () => {
    const g = clean();
    g.state.upgrades.fieldSize = 2;
    g.state.coins = num(10_000);
    g.state.potatoes.yukon = num(40);
    buyUpgrade(g, 'farmhands');
    expect(g.state.farmhands.length).toBe(0);
    tick(g, 0.05);
    expect(g.state.farmhands.length).toBe(1);
    const before = g.state.run.potatoesHarvested.toNumber();
    fastForward(g, 300, 0.05);
    expect(g.state.run.potatoesHarvested.toNumber()).toBeGreaterThan(before + 30);
  });

  it('Union of Farmhands halves the interval', () => {
    const g = clean();
    g.state.goldenSpuds = num(1e6);
    for (const id of ['green_thumb', 'pocket_sprinkler', 'good_dirt', 'muscle_memory', 'farmers_pride', 'farmhand_union']) expect(buyNode(g, id), id).toBe(true);
    expect(g.stats.farmhandInterval).toBe(1);
  });
});

describe('Auto-Sell (§4.5)', () => {
  it('sells 10%/s above the reserve once Teenager at the Stand is owned', () => {
    const g = clean();
    g.state.potatoes.yukon = num(110);
    fastForward(g, 1, 0.05);
    expect(g.state.coins.toNumber()).toBe(0);
    g.state.goldenSpuds = num(100);
    buyNode(g, 'haggler');
    buyNode(g, 'teenager_stand');
    fastForward(g, 1, 0.05);
    expect(g.state.potatoes.yukon.toNumber()).toBeCloseTo(100, 5); // 10% of 100 above reserve
    expect(g.state.coins.toNumber()).toBeCloseTo(10 * 1.2, 5); // Haggler ×1.2
    expect(g.state.run.coinsEarned.toNumber()).toBeCloseTo(12, 5);
  });
});

describe('rates and determinism', () => {
  it('rolling 10 s average of earnings and best rate', () => {
    const g = clean();
    for (let i = 0; i < 10; i++) {
      g.state.run.rates.curCoins += 5; // as if 5 coins were earned during this second
      fastForward(g, 1, 0.05);
    }
    expect(currentRates(g.state).coinsPerSec).toBeCloseTo(5);
    expect(g.state.run.bestCoinsPerSec).toBeCloseTo(5);
  });

  it('automation stays deterministic', () => {
    const run = () => {
      const g = clean(9);
      g.state.coins = num(1e6);
      g.state.run.coinsEarned = num(1000);
      g.state.potatoes.yukon = num(30);
      buyUpgrade(g, 'fieldSize');
      buyUpgrade(g, 'fieldSize');
      buyUpgrade(g, 'farmhands');
      buyUpgrade(g, 'sprinklers');
      placeSprinkler(g, 1, 1);
      fastForward(g, 120, 0.05);
      return serialize(g.state);
    };
    expect(run()).toBe(run());
  });
});
