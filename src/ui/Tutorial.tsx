// §3.6 (GDD v1.7) first-time tutorial UI: Grandma's speech bubble, the arrow + highlight ring, and the
// tutorial-only Market and Upgrades views. The rules and step logic live in src/core/tutorial.ts.
import { driver } from '../game/driver';
import { tutorialAnchor } from '../game/uiState';
import { sell } from '../core/actions';
import { buyClearTheLand, skipTutorial, TUTORIAL_STEPS } from '../core/tutorial';
import { BALANCE } from '../data/balance';
import { fmt, useGame } from './hooks';
import { Icon } from './Icon';

/** Grandma's lines (draft copy from the §3.6 table). */
export const GRANDMA_SAYS: Record<number, string> = {
  [TUTORIAL_STEPS.plant]: 'Every potato farm starts with one potato. Click the soil to plant it.',
  [TUTORIAL_STEPS.water]: 'Now give it a drink. Click it again.',
  [TUTORIAL_STEPS.grow]: 'Now we wait. Not long, potatoes are eager.',
  [TUTORIAL_STEPS.harvest]: 'Ready! Click to dig it up.',
  [TUTORIAL_STEPS.sell]: 'Three from one! Take one to market, keep the rest for planting.',
  [TUTORIAL_STEPS.upgrade]: 'A coin! Spend it on clearing some more land.',
};

function GrandmaBubble({ step, class: cls = '', style }: { step: number; class?: string; style?: Record<string, string> }) {
  return (
    <div class={`grandma-bubble ${cls}`} style={style} role="status">
      <span class="grandma-face" aria-hidden="true">
        👵
      </span>
      <div>
        <p>{GRANDMA_SAYS[step]}</p>
        <button class="link skip-tutorial" onClick={() => driver.dispatch((g) => skipTutorial(g))}>
          Skip tutorial
        </button>
      </div>
    </div>
  );
}

/** Field steps (plant, water, grow, harvest): bubble beside the centre plot; arrow + ring when it takes a click. */
export function TutorialGuide() {
  const g = useGame();
  const s = g.state;
  const a = tutorialAnchor.value;
  if (s.tutorialDone || s.tutorialStep > TUTORIAL_STEPS.harvest || !a) return null;
  const clickable = s.tutorialStep !== TUTORIAL_STEPS.grow;
  const px = (n: number) => `${Math.round(n)}px`;
  // Beside the plot on wide screens; above it when there isn't room on the right.
  const right = a.x + a.size / 2 + 24 + 300 < window.innerWidth;
  const bubbleStyle = right
    ? { left: px(a.x + a.size / 2 + 24), top: px(a.y - 40) }
    : { left: px(Math.max(8, a.x - 150)), top: px(Math.max(8, a.y - a.size / 2 - 150)) };
  return (
    <div class="tutorial-layer">
      {clickable && (
        <>
          <div class="tut-ring" style={{ left: px(a.x - a.size / 2 - 4), top: px(a.y - a.size / 2 - 4), width: px(a.size + 8), height: px(a.size + 8) }} />
          <div class="tut-arrow" style={{ left: px(a.x - 14), top: px(a.y - a.size / 2 - 40) }}>
            ▼
          </div>
        </>
      )}
      <GrandmaBubble step={s.tutorialStep} class={right ? 'side-right' : 'above'} style={bubbleStyle} />
    </div>
  );
}

/** Step 5: the Market with only `Sell 1`. */
export function TutorialMarket() {
  const g = useGame();
  const s = g.state;
  const v = s.selectedVariety;
  return (
    <div class="market">
      <GrandmaBubble step={TUTORIAL_STEPS.sell} class="in-panel" />
      <section class="card">
        <h3>Sell potatoes</h3>
        <p class="muted small">You have {fmt(s.potatoes[v].floor())} 🥔</p>
        <div class="row">
          <span class="tut-target-wrap">
            <span class="tut-arrow inline">▼</span>
            <button class="tut-target" disabled={s.potatoes[v].lt(1)} onClick={() => driver.dispatch((g) => sell(g, v, 1))}>
              Sell 1
            </button>
          </span>
        </div>
      </section>
    </div>
  );
}

/** Step 6: the Upgrades tab with only the one-off "Clear the Land" card (not a Field Size level). */
export function TutorialUpgrades() {
  const g = useGame();
  const cost = BALANCE.tutorial.clearLandCost;
  return (
    <div class="upgrades">
      <GrandmaBubble step={TUTORIAL_STEPS.upgrade} class="in-panel" />
      <span class="tut-target-wrap">
        <span class="tut-arrow inline">▼</span>
        <button class="card upgrade buyable tut-target" disabled={g.state.coins.lt(cost)} onClick={() => driver.dispatch((g) => buyClearTheLand(g))}>
          <div class="up-head">
            <span class="up-name">Clear the Land</span>
          </div>
          <div class="muted small">Clears the weeds around your plot (1×1 → 3×3)</div>
          <div class="up-cost">
            {cost} <Icon name="coin" />
          </div>
        </button>
      </span>
    </div>
  );
}
