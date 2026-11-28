import { describe, expect, it } from 'vitest';
import { createGame, newGameState } from '../src/core/game';
import { rawGsGain, retire, retirePreview, startNewFarm } from '../src/core/prestige';
import { buyNode } from '../src/core/skills';
import { num } from '../src/core/num';
import { BALANCE } from '../src/data/balance';

const T = BALANCE.prestige.retireMinRunCoins;
const firstRunGs = (coins: number) => Math.floor(Math.sqrt(coins / 1000));
import { deserialize, serialize } from '../src/core/save';
import { tick } from '../src/core/tick';
import { applyAction, buyUpgrade, sell } from '../src/core/actions';

const earn = (g: ReturnType<typeof createGame>, coins: number) => {
  g.state.potatoes.yukon = num(coins + 10);
  sell(g, 'yukon', 'all');
};

describe('Golden Spud formula (§5.1 v0.8: all-time coins)', () => {
  it('first run matches the GDD examples', () => {
    expect(Math.floor(rawGsGain(num(0), num(25_000), 1, 0))).toBe(5);
    expect(Math.floor(rawGsGain(num(0), num(100_000), 1, 0))).toBe(10);
    expect(Math.floor(rawGsGain(num(0), num(1e6), 1, 0))).toBe(31);
    expect(Math.floor(rawGsGain(num(0), num(25_000), 1.5, 0))).toBe(7);
  });
  it('later runs pay for coins earned relative to everything before', () => {
    // L_before = 100K, run = 100K: sqrt(200) - sqrt(100) = 4.142
    expect(rawGsGain(num(100_000), num(100_000), 1, 0)).toBeCloseTo(4.142, 3);
    // a tiny run after a huge one is worth almost nothing
    expect(rawGsGain(num(1e9), num(30_000), 1, 0)).toBeLessThan(0.5);
    // the carried fraction counts
    expect(rawGsGain(num(0), num(0), 1, 0.7)).toBeCloseTo(0.7);
  });
});

describe('Retire flow (§5.1a)', () => {
  it('needs the run-coin threshold and ≥ 1 ✨; preview shows gs and next threshold', () => {
    const g = createGame(newGameState(11));
    expect(retirePreview(g).available).toBe(false);
    expect(retire(g).toNumber()).toBe(0);
    earn(g, T - 1);
    expect(retirePreview(g).available).toBe(false);
    earn(g, 15_000);
    const total = T - 1 + 15_000;
    const p = retirePreview(g);
    expect(p.available).toBe(true);
    expect(p.gs.toNumber()).toBe(firstRunGs(total));
    expect(p.nextAt.toNumber()).toBe((firstRunGs(total) + 1) ** 2 * 1000);
  });

  it('needs ≥ 1 ✨ even above the threshold (after a huge previous total)', () => {
    const g = createGame(newGameState(11));
    g.state.lifetime.coinsEarned = num(1e12); // as if earned in earlier runs
    earn(g, T + 5_000);
    const p = retirePreview(g);
    expect(p.thresholdMet).toBe(true);
    expect(p.gs.toNumber()).toBe(0);
    expect(p.available).toBe(false);
    expect(rawGsGain(num(1e12), p.nextAt, 1, 0)).toBeGreaterThanOrEqual(1 - 1e-9);
  });

  it('carries the fraction between retirements and uses all-time coins', () => {
    const g = createGame(newGameState(16));
    const c = T + 10_000;
    const raw1 = Math.sqrt(c / 1000);
    earn(g, c);
    expect(retire(g).toNumber()).toBe(Math.floor(raw1));
    expect(g.state.gsFraction).toBeCloseTo(raw1 - Math.floor(raw1), 6);
    startNewFarm(g);
    earn(g, c); // sqrt(2c) - sqrt(c) + carried fraction
    const raw2 = Math.sqrt((2 * c) / 1000) - raw1 + (raw1 - Math.floor(raw1));
    const p = retirePreview(g);
    expect(p.gs.toNumber()).toBe(Math.floor(raw2));
    expect(p.raw).toBeCloseTo(raw2, 6);
  });

  it('grants GS, resets the run, keeps skills, goes between runs, then starts a new farm', () => {
    const g = createGame(newGameState(12));
    g.state.goldenSpuds = num(100);
    buyNode(g, 'nest_egg');
    buyNode(g, 'green_thumb');
    earn(g, 100_000);
    buyUpgrade(g, 'fieldSize');
    const gsBefore = g.state.goldenSpuds.toNumber();
    const gained = retire(g).toNumber();
    expect(gained).toBe(10);
    expect(g.state.goldenSpuds.toNumber()).toBe(gsBefore + 10);
    expect(g.state.phase).toBe('betweenRuns');
    expect(g.state.lifetime.retirements).toBe(1);
    expect(g.state.lastRetirement?.farmNumber).toBe(1);
    expect(g.state.coins.toNumber()).toBe(0);

    // frozen between runs
    const t = g.state.run.timePlayed;
    tick(g, 1);
    expect(g.state.run.timePlayed).toBe(t);

    // Between runs: spend GS, then the next run gets the bonuses.
    buyNode(g, 'nest_egg');
    expect(startNewFarm(g)).toBe(true);
    expect(g.state.phase).toBe('farming');
    expect(g.state.coins.toNumber()).toBe(100); // Nest Egg level 2
    expect(g.state.upgrades.fieldSize).toBe(0);
    expect(g.state.field.size).toBe(3);
    expect(g.state.potatoes.yukon.toNumber()).toBe(5);
    expect(g.state.skills.green_thumb).toBe(1);
    expect(g.state.run.coinsEarned.toNumber()).toBe(0);
  });

  it('Muscle Memory keeps tools; Pocket Sprinkler places a sprinkler near the centre', () => {
    const g = createGame(newGameState(13));
    g.state.goldenSpuds = num(1000);
    for (const id of ['good_dirt', 'muscle_memory', 'muscle_memory', 'green_thumb', 'pocket_sprinkler']) expect(buyNode(g, id), id).toBe(true);
    earn(g, T);
    retire(g);
    startNewFarm(g);
    expect(g.state.upgrades.wateringCan).toBe(2);
    expect(g.state.upgrades.seedBag).toBe(2);
    expect(g.state.upgrades.hoe).toBe(2);
    const sprinklers = Object.entries(g.state.field.plots).filter(([, p]) => p.kind === 'sprinkler');
    expect(sprinklers).toHaveLength(1);
    const [x, y] = sprinklers[0][0].split(',').map(Number);
    expect(Math.abs(x - 1)).toBeLessThanOrEqual(1);
    expect(Math.abs(y - 1)).toBeLessThanOrEqual(1);
  });

  it('a reload between Retire and Start New Farm lands between runs (§5.1a step 6)', () => {
    const g = createGame(newGameState(14));
    earn(g, T);
    retire(g);
    const back = createGame(deserialize(serialize(g.state)));
    expect(back.state.phase).toBe('betweenRuns');
    expect(back.state.lastRetirement?.gsGained.toNumber()).toBe(firstRunGs(T));
  });

  it('new farms are deterministic', () => {
    const run = () => {
      const g = createGame(newGameState(15));
      applyAction(g, 'plant', 0, 0);
      earn(g, 50_000);
      retire(g);
      startNewFarm(g);
      return serialize(g.state).replace(/"lastSaved":\d+/, '');
    };
    expect(run()).toBe(run());
  });
});
