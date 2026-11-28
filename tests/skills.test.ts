import { describe, expect, it } from 'vitest';
import { createGame, newGameState, SAVE_VERSION, startRun } from '../src/core/game';
import { buyNode, nodeCost, nodeStatus, nodeVisibility, NODE_BY_ID, revealedRings, unlockedFeatures } from '../src/core/skills';
import { num } from '../src/core/num';
import { deserialize, serialize } from '../src/core/save';
import { harvestYield } from '../src/core/actions';
import { ROOT_ID, SKILL_NODES } from '../src/data/skillTree';

const rich = () => {
  const g = createGame(newGameState(5));
  g.state.goldenSpuds = num(1000);
  return g;
};

describe('skill tree data', () => {
  it('connections point at real nodes and ids are unique', () => {
    const ids = new Set(SKILL_NODES.map((n) => n.id));
    expect(ids.size).toBe(SKILL_NODES.length);
    for (const n of SKILL_NODES) for (const c of n.connections) expect(ids.has(c), `${n.id} → ${c}`).toBe(true);
  });
  it('every node is reachable from the root', () => {
    const g = rich();
    g.state.goldenSpuds = num(1e12);
    g.state.coins = num(1e12);
    // buy greedily until nothing changes
    let bought = true;
    while (bought) {
      bought = false;
      for (const n of SKILL_NODES) if (buyNode(g, n.id)) bought = true;
    }
    for (const n of SKILL_NODES) expect(nodeStatus(g.state, n.id), n.id).toBe('maxed');
  });
});

describe('skill rules (§6.1)', () => {
  it('root is owned; only nodes next to owned nodes are buyable', () => {
    const g = rich();
    expect(nodeVisibility(g.state, ROOT_ID)).toBe('owned');
    expect(nodeVisibility(g.state, 'green_thumb')).toBe('frontier');
    expect(nodeVisibility(g.state, 'pocket_sprinkler')).toBe('offpath');
    expect(nodeVisibility(g.state, 'seed_catalogue')).toBe('silhouette');
    expect(buyNode(g, 'pocket_sprinkler')).toBe(false);
    expect(buyNode(g, 'green_thumb')).toBe(true);
    expect(nodeVisibility(g.state, 'pocket_sprinkler')).toBe('frontier');
  });

  it("v0.6 gates: a Ring 1 node next to an owned Ring 0 node is not buyable until Farmer's Pride is owned", () => {
    const g = rich();
    for (const id of ['green_thumb', 'pocket_sprinkler']) expect(buyNode(g, id), id).toBe(true);
    // farmhand_union is path-adjacent to pocket_sprinkler but Ring 1 is still a silhouette.
    expect(nodeVisibility(g.state, 'farmhand_union')).toBe('silhouette');
    expect(nodeStatus(g.state, 'farmhand_union')).toBe('locked');
    expect(buyNode(g, 'farmhand_union')).toBe(false);
    for (const id of ['good_dirt', 'muscle_memory', 'farmers_pride']) expect(buyNode(g, id), id).toBe(true);
    expect(buyNode(g, 'farmhand_union')).toBe(true);
    // Every Ring 1 entry point is now buyable via its own Ring 0 parent.
    expect(nodeVisibility(g.state, 'seed_catalogue')).toBe('frontier');
    expect(nodeVisibility(g.state, 'bigger_barn')).toBe('offpath'); // needs almanac_reader
  });

    it('costs base × growth^level and deducts Golden Spuds', () => {
    const g = rich();
    const gt = NODE_BY_ID.green_thumb;
    expect(nodeCost(gt, 0).toNumber()).toBe(1);
    expect(nodeCost(gt, 3).toNumber()).toBe(8);
    buyNode(g, 'green_thumb');
    buyNode(g, 'green_thumb');
    expect(g.state.goldenSpuds.toNumber()).toBe(1000 - 1 - 2);
    expect(g.state.skills.green_thumb).toBe(2);
  });

  it('cannot buy without enough Golden Spuds', () => {
    const g = createGame(newGameState(5));
    expect(nodeStatus(g.state, 'green_thumb')).toBe('unaffordable');
    expect(buyNode(g, 'green_thumb')).toBe(false);
  });

  it('effects feed the stat system', () => {
    const g = rich();
    buyNode(g, 'green_thumb');
    buyNode(g, 'haggler');
    buyNode(g, 'good_dirt');
    expect(g.stats.yieldMult).toBeCloseTo(1.25);
    expect(g.stats.sellPriceMult).toBeCloseTo(1.2);
    expect(g.stats.growTime).toBeCloseTo(10.8);
    expect(harvestYield(g, { kind: 'crop', fertile: false, variety: 'yukon', progress: 1, watered: true, lastVariety: null })).toBeCloseTo(3.75);
  });

  it('byLevel tables (Nest Egg 25/100/500) and run start', () => {
    const g = rich();
    buyNode(g, 'nest_egg');
    expect(g.stats.startingCoins).toBe(25);
    buyNode(g, 'nest_egg');
    buyNode(g, 'nest_egg');
    expect(g.stats.startingCoins).toBe(500);
    startRun(g.state, 9);
    expect(g.state.coins.toNumber()).toBe(500);
  });

  it('🪙 nodes are run-only: bought with coins, reset by a new run', () => {
    const g = rich();
    g.state.goldenSpuds = num(1e6);
    for (const id of ['haggler', 'teenager_stand', 'farmers_pride', 'seed_catalogue', 'deep_roots']) expect(buyNode(g, id), id).toBe(true);
    g.state.coins = num(300_000);
    const before = g.stats.sellPriceMult;
    expect(buyNode(g, 'county_fair')).toBe(true);
    expect(g.state.coins.toNumber()).toBe(50_000);
    expect(g.state.run.coinNodes.county_fair).toBe(1);
    expect(g.state.skills.county_fair).toBeUndefined();
    expect(g.stats.sellPriceMult).toBeCloseTo(before * 2);
    startRun(g.state, 3);
    expect(g.state.run.coinNodes).toEqual({});
    expect(g.state.skills.deep_roots).toBe(1);
  });

  it('Bulk Discount enables Buy Max', async () => {
    const { buyMaxUpgrade } = await import('../src/core/actions');
    const g = rich();
    buyNode(g, 'haggler');
    buyNode(g, 'bulk_discount');
    expect(unlockedFeatures(g.state).has('buyMax')).toBe(true);
    const { upgradeCost } = await import('../src/core/actions');
    g.state.coins = [0, 1, 2].reduce((acc, l) => acc.add(upgradeCost('wateringCan', l)), num(0));
    expect(buyMaxUpgrade(g, 'wateringCan')).toBe(3);
    expect(g.state.coins.toNumber()).toBe(0);
  });

  it('Bigger Barn raises the Field Size cap to 15', () => {
    const g = rich();
    g.state.goldenSpuds = num(1e6);
    for (const id of ['haggler', 'teenager_stand', 'farmers_pride', 'nest_egg', 'almanac_reader', 'bigger_barn']) expect(buyNode(g, id), id).toBe(true);
    expect(g.stats.fieldSizeMax).toBe(15);
  });

  it('unlock effects and ring reveal', () => {
    const g = rich();
    buyNode(g, 'haggler');
    buyNode(g, 'teenager_stand');
    expect(unlockedFeatures(g.state).has('autoSell')).toBe(true);
    expect(revealedRings(g.state).has(1)).toBe(false);
    buyNode(g, 'farmers_pride');
    expect(revealedRings(g.state).has(1)).toBe(true);
    expect(g.stats.gsGainMult).toBeCloseTo(1.5);
  });

  it('skills survive save/load; v1 saves migrate', () => {
    const g = rich();
    buyNode(g, 'green_thumb');
    const back = deserialize(serialize(g.state));
    expect(back.skills.green_thumb).toBe(1);

    const v1 = JSON.parse(serialize(g.state));
    v1.saveVersion = 1;
    delete v1.skills;
    delete v1.run.coinNodes;
    v1.seedReserve = 17; // v1/v2 stored a single number
    const migrated = deserialize(JSON.stringify(v1));
    expect(migrated.seedReserve.yukon).toBe(17);
    expect(migrated.seedReserve.russet).toBe(17);
    expect(migrated.saveVersion).toBe(SAVE_VERSION);
    expect(migrated.skills).toEqual({});
    expect(migrated.run.coinNodes).toEqual({});
  });
});
