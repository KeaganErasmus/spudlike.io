// §3.6 (GDD v1.7) first-time tutorial: it must end in exactly the §4.2 starting state.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { createGame, newGameState, type Game } from '../src/core/game';
import { applyAuto, sell } from '../src/core/actions';
import { key } from '../src/core/field';
import { fastForward, tick } from '../src/core/tick';
import { deserialize, serialize } from '../src/core/save';
import { retire, startNewFarm } from '../src/core/prestige';
import { num } from '../src/core/num';
import { beginTutorial, buyClearTheLand, skipTutorial, TUTORIAL_STEPS, tutorialPlot } from '../src/core/tutorial';
import type { GameState } from '../src/core/types';

const SEED = 4242;

function tutorialGame(seed = SEED): Game {
  return createGame(beginTutorial(newGameState(seed)));
}

/** §4.2 for this seed: the standard new state, with the centre forced to plain Soil (§3.6 Setup). */
function expectedStart(seed = SEED): GameState {
  const s = newGameState(seed);
  const [cx, cy] = tutorialPlot(s);
  s.field.plots[key(cx, cy)] = { kind: 'soil', fertile: false, lastVariety: null };
  return s;
}

/** Everything except run/lifetime stats (the tutorial's harvest and 1 🪙 count toward them, §3.6). */
function core(s: GameState) {
  const { run: _run, lifetime: _lifetime, ...rest } = s;
  return rest;
}

function clickCentre(g: Game): number {
  const [cx, cy] = tutorialPlot(g.state);
  const n = applyAuto(g, cx, cy, new Set());
  tick(g, 0.05);
  return n;
}

/** Play the tutorial up to (not including) `upTo`. */
function playTo(g: Game, upTo: number): void {
  const yukon = () => g.state.potatoes.yukon.toNumber();
  if (upTo > TUTORIAL_STEPS.plant) {
    expect(clickCentre(g)).toBe(1);
    expect(yukon()).toBe(0);
  }
  if (upTo > TUTORIAL_STEPS.water) expect(clickCentre(g)).toBe(1);
  if (upTo > TUTORIAL_STEPS.grow) fastForward(g, BALANCE.tutorial.tutorialGrowTime, 0.05);
  if (upTo > TUTORIAL_STEPS.harvest) {
    expect(clickCentre(g)).toBe(1);
    expect(yukon()).toBe(3);
  }
  if (upTo > TUTORIAL_STEPS.sell) {
    sell(g, 'yukon', 1);
    tick(g, 0.05);
    expect(g.state.coins.toNumber()).toBe(1);
  }
  expect(g.state.tutorialStep).toBe(upTo);
}

describe('first-time tutorial (§3.6)', () => {
  it('sets up one plot, 1 potato, 0 coins, on the normal terrain', () => {
    const g = tutorialGame();
    expect(g.state.tutorialDone).toBe(false);
    expect(g.state.tutorialStep).toBe(TUTORIAL_STEPS.plant);
    expect(g.state.potatoes.yukon.toNumber()).toBe(1);
    expect(g.state.coins.toNumber()).toBe(0);
    expect(g.state.field).toEqual(expectedStart().field);
  });

  it('only the centre plot accepts input, and only in the field steps', () => {
    const g = tutorialGame();
    const [cx, cy] = tutorialPlot(g.state);
    expect(applyAuto(g, cx + 1, cy, new Set())).toBe(0);
    playTo(g, TUTORIAL_STEPS.grow);
    fastForward(g, BALANCE.tutorial.tutorialGrowTime - 0.5, 0.05);
    expect(g.state.tutorialStep).toBe(TUTORIAL_STEPS.grow); // 4 s, not 12 s
    fastForward(g, 0.5, 0.05);
    expect(g.state.tutorialStep).toBe(TUTORIAL_STEPS.harvest);
    clickCentre(g);
    expect(g.state.tutorialStep).toBe(TUTORIAL_STEPS.sell);
    expect(applyAuto(g, cx, cy, new Set())).toBe(0); // can't replant during the market steps
  });

  it('finishing ends in exactly the §4.2 starting state', () => {
    const g = tutorialGame();
    playTo(g, TUTORIAL_STEPS.upgrade);
    const ups = { ...g.state.upgrades };
    expect(buyClearTheLand(g)).toBe(true);
    expect(g.state.upgrades).toEqual(ups); // Clear the Land is not a Field Size level
    expect(g.state.tutorialDone).toBe(true);
    expect(g.state.tutorialStep).toBe(TUTORIAL_STEPS.done);
    expect(g.state.potatoes.yukon.toNumber()).toBe(5);
    expect(g.state.coins.toNumber()).toBe(0);
    expect(g.state.field.size).toBe(3);
    expect(core(g.state)).toEqual(core(expectedStart()));
    expect(g.state.run.coinsEarned.toNumber()).toBe(1); // the 1 🪙 counts toward run stats
  });

  for (let step = TUTORIAL_STEPS.plant; step <= TUTORIAL_STEPS.upgrade; step++) {
    it(`Skip at step ${step} ends in the same §4.2 state`, () => {
      const g = tutorialGame();
      playTo(g, step);
      skipTutorial(g);
      expect(g.state.tutorialDone).toBe(true);
      expect(core(g.state)).toEqual(core(expectedStart()));
    });
  }

  it('Clear the Land needs step 6 and 1 coin', () => {
    const g = tutorialGame();
    g.state.coins = num(100);
    expect(buyClearTheLand(g)).toBe(false);
    expect(g.state.tutorialDone).toBe(false);
  });

  it('resumes mid-tutorial after save → load', () => {
    const g = tutorialGame();
    playTo(g, TUTORIAL_STEPS.grow);
    fastForward(g, 1.3, 0.05);
    const loaded = createGame(deserialize(serialize(g.state)));
    expect(loaded.state).toEqual(g.state);
    for (const x of [g, loaded]) fastForward(x, 5, 0.05);
    expect(loaded.state).toEqual(g.state);
    expect(loaded.state.tutorialStep).toBe(TUTORIAL_STEPS.harvest);
  });

  it('Retire never replays it', () => {
    const g = tutorialGame();
    skipTutorial(g);
    g.state.coins = num(BALANCE.prestige.retireMinRunCoins);
    g.state.run.coinsEarned = num(BALANCE.prestige.retireMinRunCoins);
    g.state.lifetime.coinsEarned = num(BALANCE.prestige.retireMinRunCoins);
    retire(g);
    startNewFarm(g);
    expect(g.state.tutorialDone).toBe(true);
  });

  it('the standard new state (bot, tests) starts with the tutorial done', () => {
    expect(newGameState(1).tutorialDone).toBe(true);
  });
});
