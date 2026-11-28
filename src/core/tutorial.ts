// §3.6 (GDD v1.7) first-time tutorial: plant → water → grow → harvest → sell → Clear the Land.
// Runs only on a brand-new save (incl. after a hard reset), never after Retire, and always ends in exactly §4.2.
import { BALANCE } from '../data/balance';
import { DEFAULT_VARIETY } from '../data/varieties';
import { key } from './field';
import type { Game } from './game';
import { num } from './num';
import { computeStats } from './stats';
import type { GameState, Plot } from './types';

/** Steps, as in the §3.6 table. 7 = Done. */
export const TUTORIAL_STEPS = { plant: 1, water: 2, grow: 3, harvest: 4, sell: 5, upgrade: 6, done: 7 } as const;
export type TutorialStep = (typeof TUTORIAL_STEPS)[keyof typeof TUTORIAL_STEPS];

export const inTutorial = (s: GameState): boolean => !s.tutorialDone;

/** The tutorial's only plot: the centre of the starting 3×3 field. */
export function tutorialPlot(s: GameState): [number, number] {
  const f = s.field;
  return [f.minX + Math.floor((f.size - 1) / 2), f.minY + Math.floor((f.size - 1) / 2)];
}

const plainSoil = (): Plot => ({ kind: 'soil', fertile: false, lastVariety: null });

/** Does the field accept player input on (x, y)? Outside the tutorial, always; inside, only the centre during field steps. */
export function tutorialAcceptsPlot(s: GameState, x: number, y: number): boolean {
  if (s.tutorialDone) return true;
  const step = s.tutorialStep;
  if (step !== TUTORIAL_STEPS.plant && step !== TUTORIAL_STEPS.water && step !== TUTORIAL_STEPS.harvest) return false;
  const [cx, cy] = tutorialPlot(s);
  return x === cx && y === cy;
}

/** Turn a freshly generated new save (§4.2 state, normal terrain and RNG) into the tutorial's opening (§3.6 Setup). */
export function beginTutorial(s: GameState): GameState {
  const [cx, cy] = tutorialPlot(s);
  s.field.plots[key(cx, cy)] = plainSoil();
  s.potatoes[DEFAULT_VARIETY] = num(BALANCE.tutorial.startPotatoes);
  s.coins = num(0);
  s.tutorialDone = false;
  s.tutorialStep = TUTORIAL_STEPS.plant;
  return s;
}

/** Called every tick: advance through the field and market steps as their conditions are met. */
export function tickTutorial(g: Game): void {
  const s = g.state;
  if (s.tutorialDone) return;
  const [cx, cy] = tutorialPlot(s);
  for (;;) {
    const p = s.field.plots[key(cx, cy)];
    const step = s.tutorialStep;
    let next = false;
    if (step === TUTORIAL_STEPS.plant) next = p.kind === 'crop';
    else if (step === TUTORIAL_STEPS.water) next = p.kind === 'crop' && p.watered;
    else if (step === TUTORIAL_STEPS.grow) next = p.kind === 'crop' && p.progress >= 1;
    else if (step === TUTORIAL_STEPS.harvest) next = p.kind === 'soil';
    else if (step === TUTORIAL_STEPS.sell) next = s.coins.gte(1);
    if (!next) return;
    s.tutorialStep = step + 1;
    g.events.push({ type: 'tutorial_step', step: s.tutorialStep });
  }
}

/** Step 6: buy the one-off "Clear the Land" card. Fixed price, independent of upgradeCostMultiplier. */
export function buyClearTheLand(g: Game): boolean {
  const s = g.state;
  if (s.tutorialDone || s.tutorialStep !== TUTORIAL_STEPS.upgrade) return false;
  const cost = num(BALANCE.tutorial.clearLandCost);
  if (s.coins.lt(cost)) return false;
  s.coins = s.coins.sub(cost);
  finishTutorial(g, false);
  return true;
}

/** Skip link (any step): jump straight to the finish state. */
export function skipTutorial(g: Game): void {
  if (!g.state.tutorialDone) finishTutorial(g, true);
}

/**
 * Step 7: the weeds clear and Grandma tops the player up, leaving exactly §4.2:
 * start potatoes and coins, a 3×3 field (terrain revealed, centre plain Soil), every upgrade at level 0.
 */
function finishTutorial(g: Game, skipped: boolean): void {
  const s = g.state;
  const stats = computeStats(s);
  const [cx, cy] = tutorialPlot(s);
  s.field.plots[key(cx, cy)] = plainSoil();
  s.potatoes[DEFAULT_VARIETY] = num(stats.startingPotatoes);
  s.coins = num(stats.startingCoins);
  s.tutorialStep = TUTORIAL_STEPS.done;
  s.tutorialDone = true;
  g.events.push({ type: 'tutorial_done', skipped });
}
