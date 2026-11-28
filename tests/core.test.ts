import { BALANCE } from '../src/data/balance';
import { describe, expect, it } from 'vitest';
import { createGame, newGameState, type Game } from '../src/core/game';
import { applyAction, autoActionFor, buySeeds, buyUpgrade, sell, upgradeCost, upgradeStatus } from '../src/core/actions';
import { brushRect, getPlot, key } from '../src/core/field';
import { tick, fastForward } from '../src/core/tick';
import { serialize, deserialize, toExportString, fromExportString } from '../src/core/save';
import { formatNum } from '../src/core/format';
import { num } from '../src/core/num';
import type { Plot } from '../src/core/types';

/** A game with a clean (rock-free, non-fertile) field for predictable tests. */
function cleanGame(seed = 42): Game {
  const g = createGame(newGameState(seed));
  for (const k in g.state.field.plots) g.state.field.plots[k] = { kind: 'soil', fertile: false, lastVariety: null };
  return g;
}

const crop = (g: Game, x: number, y: number) => getPlot(g.state.field, x, y) as Extract<Plot, { kind: 'crop' }>;

describe('starting state (§4.2)', () => {
  it('starts with 5 potatoes, 0 coins, 3x3 field', () => {
    const g = createGame(newGameState(1));
    expect(g.state.potatoes.yukon.toNumber()).toBe(5);
    expect(g.state.coins.toNumber()).toBe(0);
    expect(g.state.field.size).toBe(3);
    expect(Object.keys(g.state.field.plots)).toHaveLength(9);
  });

  it('is deterministic for a seed', () => {
    const a = createGame(newGameState(123));
    const b = createGame(newGameState(123));
    expect(serialize(a.state)).toBe(serialize(b.state));
  });
});

describe('plant / water / grow / harvest (§3.3)', () => {
  it('planting costs one potato', () => {
    const g = cleanGame();
    expect(applyAction(g, 'plant', 0, 0)).toBe(1);
    expect(g.state.potatoes.yukon.toNumber()).toBe(4);
    expect(crop(g, 0, 0).kind).toBe('crop');
  });

  it('watered crop is ready after 12 s; dry crop grows at 25%', () => {
    const g = cleanGame();
    applyAction(g, 'plant', 0, 0);
    applyAction(g, 'plant', 1, 0);
    applyAction(g, 'water', 0, 0);
    for (let i = 0; i < 240; i++) tick(g, 0.05);
    expect(crop(g, 0, 0).progress).toBe(1);
    expect(crop(g, 1, 0).progress).toBeCloseTo(0.25, 5);
  });

  it('harvest gives 3 and returns plot to soil', () => {
    const g = cleanGame();
    applyAction(g, 'plant', 0, 0);
    applyAction(g, 'water', 0, 0);
    fastForward(g, 12, 0.05);
    expect(applyAction(g, 'harvest', 0, 0)).toBe(1);
    expect(g.state.potatoes.yukon.toNumber()).toBe(4 + 3);
    expect(getPlot(g.state.field, 0, 0)!.kind).toBe('soil');
  });

  it('fertile plots give ×1.5 with fractional remainder kept', () => {
    const g = cleanGame();
    g.state.field.plots[key(0, 0)] = { kind: 'soil', fertile: true, lastVariety: null };
    applyAction(g, 'plant', 0, 0);
    applyAction(g, 'water', 0, 0);
    fastForward(g, 12, 0.05);
    applyAction(g, 'harvest', 0, 0);
    expect(g.state.potatoes.yukon.toNumber()).toBeCloseTo(4 + 4.5);
  });

  it('cannot harvest an unready crop', () => {
    const g = cleanGame();
    applyAction(g, 'plant', 0, 0);
    expect(applyAction(g, 'harvest', 0, 0)).toBe(0);
  });
});

describe('Auto tool (§3.2, §3.4)', () => {
  it('picks the action from plot state', () => {
    const g = cleanGame();
    expect(autoActionFor(g.state.field.plots[key(0, 0)])).toBe('plant');
    applyAction(g, 'plant', 0, 0);
    expect(autoActionFor(g.state.field.plots[key(0, 0)])).toBe('water');
    applyAction(g, 'water', 0, 0);
    expect(autoActionFor(g.state.field.plots[key(0, 0)])).toBe(null);
    fastForward(g, 12, 0.05);
    expect(autoActionFor(g.state.field.plots[key(0, 0)])).toBe('harvest');
    expect(autoActionFor({ kind: 'rock', fertile: false, hits: 0 })).toBe('harvest');
  });

  it('each plot is affected at most once per drag', () => {
    const g = cleanGame();
    const visited = new Set<string>();
    applyAction(g, 'harvest', 0, 0, visited);
    g.state.field.plots[key(1, 1)] = { kind: 'rock', fertile: false, hits: 0 };
    applyAction(g, 'harvest', 1, 1, visited);
    applyAction(g, 'harvest', 1, 1, visited);
    expect((getPlot(g.state.field, 1, 1) as Extract<Plot, { kind: 'rock' }>).hits).toBe(1);
  });
});

describe('rocks (§3.2a)', () => {
  it('take 3 hits at Hoe 0 and 1 hit at Hoe ≥ 1', () => {
    const g = cleanGame();
    g.state.field.plots[key(0, 0)] = { kind: 'rock', fertile: false, hits: 0 };
    applyAction(g, 'harvest', 0, 0);
    applyAction(g, 'harvest', 0, 0);
    expect(getPlot(g.state.field, 0, 0)!.kind).toBe('rock');
    applyAction(g, 'harvest', 0, 0);
    expect(getPlot(g.state.field, 0, 0)!.kind).toBe('soil');

    g.state.field.plots[key(1, 0)] = { kind: 'rock', fertile: false, hits: 0 };
    g.state.coins = num(1000);
    expect(buyUpgrade(g, 'hoe')).toBe(true);
    applyAction(g, 'harvest', 1, 0);
    expect(getPlot(g.state.field, 1, 0)!.kind).toBe('soil');
  });
});

describe('brushes (§4.4)', () => {
  it('sizes follow the progression and clip to the field', () => {
    const g = cleanGame();
    expect(brushRect(g.state.field, 0, 1, 1)).toEqual({ x0: 1, y0: 1, x1: 1, y1: 1 });
    expect(brushRect(g.state.field, 2, 1, 1)).toEqual({ x0: 0, y0: 0, x1: 2, y1: 2 });
    expect(brushRect(g.state.field, 6, 0, 0)).toEqual({ x0: 0, y0: 0, x1: 2, y1: 2 });
  });

  it('planting with a big brush stops when out of potatoes', () => {
    const g = cleanGame();
    g.state.upgrades.seedBag = 2;
    g.stats.plantBrush = 2;
    expect(applyAction(g, 'plant', 1, 1)).toBe(5);
    expect(g.events.some((e) => e.type === 'out_of_seed')).toBe(true);
  });
});

describe('market (§4.3)', () => {
  it('sells at 1 coin each and Sell All respects the reserve', () => {
    const g = cleanGame();
    g.state.potatoes.yukon = num(25);
    sell(g, 'yukon', 'all');
    expect(g.state.potatoes.yukon.toNumber()).toBe(10);
    expect(g.state.coins.toNumber()).toBe(15);
    sell(g, 'yukon', 10); // ignores reserve
    expect(g.state.potatoes.yukon.toNumber()).toBe(0);
    expect(g.state.run.coinsEarned.toNumber()).toBe(25);
  });

  it('only sells whole potatoes', () => {
    const g = cleanGame();
    g.state.potatoes.yukon = num(2.5);
    sell(g, 'yukon', 10);
    expect(g.state.potatoes.yukon.toNumber()).toBeCloseTo(0.5);
  });

  it('buys seeds at 2 coins, as many as affordable', () => {
    const g = cleanGame();
    g.state.coins = num(7);
    expect(buySeeds(g, 'yukon', 10)).toBe(3);
    expect(g.state.coins.toNumber()).toBe(1);
  });
});

describe('upgrades (§4.4)', () => {
  it('cost = base × growth^level', () => {
    const U = BALANCE.upgrades;
    const m = BALANCE.upgradeCostMultiplier;
    expect(upgradeCost('fieldSize', 0).toNumber()).toBe(Math.ceil(U.fieldSize.baseCost * m));
    expect(upgradeCost('fieldSize', 1).toNumber()).toBe(Math.ceil(U.fieldSize.baseCost * m * U.fieldSize.growth));
    expect(upgradeCost('wateringCan', 2).toNumber()).toBe(Math.ceil(U.wateringCan.baseCost * m * U.wateringCan.growth ** 2));
  });

  it('Field Size grows the field keeping coordinates stable', () => {
    const g = cleanGame();
    applyAction(g, 'plant', 1, 1);
    g.state.coins = num(1e9);
    buyUpgrade(g, 'fieldSize');
    expect(g.state.field.size).toBe(4);
    expect(getPlot(g.state.field, 1, 1)!.kind).toBe('crop');
    buyUpgrade(g, 'fieldSize');
    expect(g.state.field.size).toBe(5);
    expect(g.state.field.minX).toBe(-1);
    expect(Object.keys(g.state.field.plots)).toHaveLength(25);
    expect(getPlot(g.state.field, 1, 1)!.kind).toBe('crop');
  });

  it('Field Size maxes at 12×12', () => {
    const g = cleanGame();
    g.state.coins = num(1e15);
    while (buyUpgrade(g, 'fieldSize'));
    expect(g.state.field.size).toBe(12);
    expect(g.state.upgrades.fieldSize).toBe(9);
    expect(upgradeStatus(g, 'fieldSize')).toBe('maxed');
  });

  it('Tilled Soil multiplies grow time; Market Stall multiplies price', () => {
    const g = cleanGame();
    g.state.coins = num(1e6);
    buyUpgrade(g, 'tilledSoil');
    expect(g.stats.growTime).toBeCloseTo(10.8);
    buyUpgrade(g, 'marketStall');
    expect(g.stats.sellPriceMult).toBeCloseTo(BALANCE.upgrades.marketStall.sellPriceMul);
  });

  it('Sprinklers / Farmhands are not buyable in M1', () => {
    const g = cleanGame();
    g.state.coins = num(1e9);
    expect(buyUpgrade(g, 'sprinklers')).toBe(false);
    expect(buyUpgrade(g, 'farmhands')).toBe(false);
  });
});

describe('Grandma (§3.5)', () => {
  it('sends 1 potato when stuck', () => {
    const g = cleanGame();
    g.state.potatoes.yukon = num(0);
    tick(g, 0.05);
    expect(g.state.potatoes.yukon.toNumber()).toBe(1);
    expect(g.events.some((e) => e.type === 'grandma')).toBe(true);
  });

  it('does not help if something is planted or seeds are affordable', () => {
    const g = cleanGame();
    applyAction(g, 'plant', 0, 0);
    g.state.potatoes.yukon = num(0);
    tick(g, 0.05);
    expect(g.state.potatoes.yukon.toNumber()).toBe(0);
  });
});

describe('saves (§12.2)', () => {
  it('round-trips state including big numbers', () => {
    const g = cleanGame();
    g.state.coins = num('1e500');
    applyAction(g, 'plant', 0, 0);
    const back = deserialize(serialize(g.state));
    expect(back.coins.eq(num('1e500'))).toBe(true);
    expect(serialize(back)).toBe(serialize(g.state));
    expect(serialize(fromExportString(toExportString(g.state)))).toBe(serialize(g.state));
  });

  it('§12.5: a mid-run state round-trips with deep equality and continues identically', () => {
    const g = createGame(newGameState(777));
    g.state.coins = num(1e6);
    buyUpgrade(g, 'fieldSize');
    buyUpgrade(g, 'seedBag');
    g.state.field.plots[key(2, 2)] = { kind: 'rock', fertile: true, hits: 2 };
    applyAction(g, 'plant', 0, 0);
    applyAction(g, 'water', 0, 0);
    fastForward(g, 3.35, 0.05);
    g.state.potatoes.yukon = g.state.potatoes.yukon.add(0.5);
    g.state.seedReserve.yukon = 17;

    const loaded = createGame(deserialize(serialize(g.state)));
    expect(loaded.state).toEqual(g.state);
    expect(loaded.stats).toEqual(g.stats);

    // Same future: tick both and grow the field (consumes RNG) and compare again.
    for (const x of [g, loaded]) {
      fastForward(x, 20, 0.05);
      buyUpgrade(x, 'fieldSize');
    }
    expect(loaded.state).toEqual(g.state);
  });

  it('rejects garbage', () => {
    expect(() => deserialize('nope')).toThrow();
    expect(() => fromExportString('!!!')).toThrow();
  });
});

describe('number formatting (§4.6)', () => {
  it('formats', () => {
    expect(formatNum(0)).toBe('0');
    expect(formatNum(999.9)).toBe('999');
    expect(formatNum(1234)).toBe('1.23K');
    expect(formatNum(45_600_000)).toBe('45.6M');
    expect(formatNum(7.89e9)).toBe('7.89B');
    expect(formatNum(1e12)).toBe('1.00T');
    expect(formatNum(1.5e33)).toBe('1.50Dc');
    expect(formatNum(num('1.23e36'))).toBe('1.23e36');
    expect(formatNum(1234, 'scientific')).toBe('1.23e3');
  });
});

describe('hold-to-farm Auto (§3.4 v0.9)', () => {
  it('resolves each plot in the brush to its own next action', async () => {
    const { applyAuto } = await import('../src/core/actions');
    const g = cleanGame();
    g.state.potatoes.yukon = num(20);
    g.stats.plantBrush = 2;
    g.stats.waterBrush = 2;
    g.stats.harvestBrush = 2; // 3×3 brushes covering the whole 3×3 field
    applyAction(g, 'plant', 0, 0, undefined, 0); // (0,0) planted, dry
    applyAction(g, 'plant', 1, 0, undefined, 0);
    crop(g, 1, 0).progress = 1; // (1,0) ready
    g.state.field.plots[key(2, 2)] = { kind: 'rock', fertile: false, hits: 0 };
    const n = applyAuto(g, 1, 1);
    expect(crop(g, 0, 0).watered).toBe(true); // dry crop → watered
    expect(getPlot(g.state.field, 1, 0)!.kind).toBe('soil'); // ready → harvested (not replanted in the same application)
    expect((getPlot(g.state.field, 2, 2) as Extract<Plot, { kind: 'rock' }>).hits).toBe(1); // rock → hit
    expect(crop(g, 2, 0).kind).toBe('crop'); // soil → planted
    expect(n).toBe(1 + 1 + 1 + 6); // water, harvest, rock, 6 empty soils planted
  });

  it('acts on each plot at most once per window; a new window allows the next action', async () => {
    const { applyAuto } = await import('../src/core/actions');
    const g = cleanGame();
    const win1 = new Set<string>();
    expect(applyAuto(g, 0, 0, win1)).toBe(1); // plant
    expect(applyAuto(g, 0, 0, win1)).toBe(0); // same window: no water yet
    expect(crop(g, 0, 0).watered).toBe(false);
    const win2 = new Set<string>();
    expect(applyAuto(g, 0, 0, win2)).toBe(1); // next window: water
    expect(crop(g, 0, 0).watered).toBe(true);
    fastForward(g, 12, 0.05);
    expect(applyAuto(g, 0, 0, new Set())).toBe(1); // ripe → harvest
    expect(getPlot(g.state.field, 0, 0)!.kind).toBe('soil');
  });

  it('uses each action\'s own brush', async () => {
    const { applyAuto } = await import('../src/core/actions');
    const g = cleanGame();
    g.state.potatoes.yukon = num(20);
    g.stats.plantBrush = 2; // 3×3 plant brush, 1×1 water brush
    for (const [x, y] of [[0, 0], [2, 2]] as const) applyAction(g, 'plant', x, y, undefined, 0);
    applyAuto(g, 1, 1);
    expect(crop(g, 0, 0).watered).toBe(false); // outside the 1×1 water brush
    expect(crop(g, 1, 1).kind).toBe('crop'); // planted by the 3×3 plant brush
  });
});

describe('farm_action events for sound (§11 v1.1)', () => {
  it('one event per application that changed something; none for a no-op', async () => {
    const { applyAuto } = await import('../src/core/actions');
    const g = cleanGame();
    g.stats.plantBrush = 2;
    g.events = [];
    applyAction(g, 'plant', 1, 1);
    expect(g.events.filter((e) => e.type === 'farm_action')).toEqual([{ type: 'farm_action', source: 'player', count: 5 }]);
    g.events = [];
    expect(applyAction(g, 'harvest', 1, 1)).toBe(0); // nothing ready: no-op
    expect(applyAuto(g, 2, 2, new Set(['2,2']))).toBe(0); // only plot already used this window
    expect(g.events.some((e) => e.type === 'farm_action')).toBe(false);
  });
});
