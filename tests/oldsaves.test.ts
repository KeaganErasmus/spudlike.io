// Load saves shaped like every earlier save version and make sure the game can run them.
import { describe, expect, it } from 'vitest';
import { createGame, newGameState, SAVE_VERSION } from '../src/core/game';
import { deserialize, serialize } from '../src/core/save';
import { fastForward } from '../src/core/tick';
import { applyAction, buyUpgrade } from '../src/core/actions';
import { retire, retirePreview, startNewFarm } from '../src/core/prestige';
import { currentRates } from '../src/core/rates';
import { nodeStatus } from '../src/core/skills';
import { SKILL_NODES } from '../src/data/skillTree';
import { farmhandTarget } from '../src/core/automation';
import { num } from '../src/core/num';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** A realistic mid-run v4 save as plain JSON. */
function v4Json(): Json {
  const g = createGame(newGameState(321));
  g.state.coins = num(5000);
  g.state.run.coinsEarned = num(5000);
  buyUpgrade(g, 'fieldSize');
  applyAction(g, 'plant', 0, 0);
  fastForward(g, 5, 0.05);
  return JSON.parse(serialize(g.state));
}

/** Strip a v4 save back to what each older version wrote. */
function downgrade(j: Json, to: 1 | 2 | 3): Json {
  // v4 additions
  delete j.phase;
  delete j.lastRetirement;
  delete j.farmhands;
  delete j.run.rates;
  delete j.run.bestCoinsPerSec;
  delete j.run.bestPotatoesPerSec;
  delete j.run.autoSellAcc;
  delete j.lifetime.bestCoinsPerSec;
  delete j.lifetime.bestPotatoesPerSec;
  delete j.settings.skipRetireConfirm;
  delete j.settings.retirePulseSeen;
  j.saveVersion = 3;
  if (to <= 2) {
    j.seedReserve = j.seedReserve.yukon;
    j.saveVersion = 2;
  }
  if (to <= 1) {
    delete j.skills;
    delete j.run.coinNodes;
    j.saveVersion = 1;
  }
  return j;
}

/** Everything the UI and renderer read on the first frame. */
function exercise(text: string): void {
  const g = createGame(deserialize(text));
  retirePreview(g);
  currentRates(g.state);
  for (const n of SKILL_NODES) nodeStatus(g.state, n.id);
  farmhandTarget(g, 0, 0);
  fastForward(g, 30, 0.05);
  applyAction(g, 'harvest', 0, 0);
  expect(g.state.phase).toBe('farming');
}

describe('old saves load and run', () => {
  for (const v of [1, 2, 3] as const) {
    it(`v${v}`, () => {
      const j = downgrade(v4Json(), v);
      expect(() => exercise(JSON.stringify(j))).not.toThrow();
    });
  }
  it('v4 mid-run', () => {
    expect(() => exercise(JSON.stringify(v4Json()))).not.toThrow();
  });
  it('v4 between runs (saved right after Retire), then Start New Farm', () => {
    const g = createGame(newGameState(5));
    g.state.coins = num(50_000);
    g.state.run.coinsEarned = num(50_000);
    retire(g);
    const back = createGame(deserialize(serialize(g.state)));
    expect(back.state.phase).toBe('betweenRuns');
    retirePreview(back);
    for (const n of SKILL_NODES) nodeStatus(back.state, n.id);
    expect(startNewFarm(back)).toBe(true);
    fastForward(back, 10, 0.05);
  });
});

describe('v5 → v6 clamps upgrades above the v1.2 caps', () => {
  it('clamps over-max levels and keeps Bigger Barn headroom for Field Size', () => {
    const j = v4Json();
    j.saveVersion = 5;
    j.gsFraction = 0;
    j.upgrades.marketStall = 17; // old cap was 20 → now 10
    j.upgrades.fertilizer = 15; // → 10
    j.upgrades.tilledSoil = 12; // → 10
    j.upgrades.sprinklers = 10; // → 8
    j.upgrades.farmhands = 9; // → 8
    j.upgrades.hoe = 3; // under the cap: unchanged
    const back = deserialize(JSON.stringify(j));
    expect(back.saveVersion).toBe(SAVE_VERSION);
    expect(back.upgrades).toMatchObject({ marketStall: 10, fertilizer: 10, tilledSoil: 10, sprinklers: 8, farmhands: 8, hoe: 3 });

    const k = v4Json();
    k.saveVersion = 5;
    k.upgrades.fieldSize = 12;
    k.skills = { bigger_barn: 1 };
    expect(deserialize(JSON.stringify(k)).upgrades.fieldSize).toBe(12); // 9 + 3
    k.skills = {};
    expect(deserialize(JSON.stringify(k)).upgrades.fieldSize).toBe(9);
  });
});

describe('v7 → v8 (GDD v1.6 + v1.7)', () => {
  it('drops the saved active tool, marks the tutorial done, and otherwise loads unchanged', () => {
    const g = createGame(newGameState(42));
    applyAction(g, 'plant', 0, 0);
    const j = JSON.parse(serialize(g.state));
    j.saveVersion = 7;
    j.tool = 'water';
    delete j.tutorialStep; // v7 saves predate the tutorial (§3.6)
    delete j.tutorialDone;
    const loaded = deserialize(JSON.stringify(j));
    expect('tool' in loaded).toBe(false);
    expect(loaded.tutorialDone).toBe(true);
    expect(loaded).toEqual(g.state);
    expect(loaded.saveVersion).toBe(SAVE_VERSION);
  });
});
