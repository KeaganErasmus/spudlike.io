import { useEffect, useState } from 'preact/hooks';
import { driver } from '../game/driver';
import { VARIETY_IDS } from '../data/varieties';
import { ZERO } from '../core/num';
import { currentRates } from '../core/rates';
import { retire, retirePreview } from '../core/prestige';
import { updateSettings } from '../core/actions';
import { formatRate } from '../core/format';
import { fmt, useGame } from './hooks';
import { retireDialogOpen } from './uiSignals';
import { BALANCE } from '../data/balance';
import { Icon } from './Icon';

export function TopBar() {
  const g = useGame();
  const s = g.state;
  const [sparkle, setSparkle] = useState(0);

  // §3.4 juice: coin sparkle on sell.
  useEffect(
    () =>
      driver.bus.on((e) => {
        if (e.type === 'sell' || e.type === 'auto_sell') setSparkle((n) => n + 1);
      }),
    [],
  );

  const totalPotatoes = VARIETY_IDS.reduce((acc, v) => acc.add(s.potatoes[v]), ZERO);
  const rates = currentRates(s);
  const nf = s.settings.numberFormat;

  // §3.6: during the tutorial the top bar shows potatoes only, and coins once the player has some.
  if (!s.tutorialDone) {
    const showCoins = s.coins.gt(0) || s.run.coinsEarned.gt(0);
    return (
      <header class="topbar">
        <div class="counter" title="Potatoes">
          <span class="icon">
            <Icon name="potato" />
          </span>
          <span class="value">{fmt(totalPotatoes)}</span>
        </div>
        {showCoins && (
          <div class="counter" title="Coins">
            <span class="icon coin-icon">
              <Icon name="coin" />
              {sparkle > 0 && <span key={sparkle} class="sparkle" />}
            </span>
            <span class="value">{fmt(s.coins)}</span>
          </div>
        )}
        <div class="spacer" />
      </header>
    );
  }

  return (
    <header class="topbar">
      <div class="counter" title="Potatoes (per second, 10 s average)">
        <span class="icon">
          <Icon name="potato" />
        </span>
        <span class="value">{fmt(totalPotatoes)}</span>
        <span class="rate">(+{formatRate(rates.potatoesPerSec, nf)}/s)</span>
      </div>
      <div class="counter" title="Coins (per second, 10 s average)">
        <span class="icon coin-icon">
          <Icon name="coin" />
          {sparkle > 0 && <span key={sparkle} class="sparkle" />}
        </span>
        <span class="value">{fmt(s.coins)}</span>
        <span class="rate">(+{formatRate(rates.coinsPerSec, nf)}/s)</span>
      </div>
      {(s.goldenSpuds.gt(0) || s.lifetime.retirements > 0) && (
        <div class="counter" title="Golden Spuds">
          <span class="icon">
            <Icon name="golden_spud" />
          </span>
          <span class="value">{fmt(s.goldenSpuds)}</span>
        </div>
      )}
      <div class="spacer" />
      {s.phase === 'farming' && <RetireButton />}
    </header>
  );
}

/** §5.1a step 1: always visible; disabled with progress below 10K; highlighted with a live preview once available. */
function RetireButton() {
  const g = useGame();
  const p = retirePreview(g);
  const s = g.state;
  const pulse = p.available && !s.settings.retirePulseSeen;
  const title = p.available
    ? `Retire now: +${fmt(p.gs)} ✨ (next ✨ at ${fmt(p.nextAt)} coins)`
    : p.thresholdMet
      ? `Earn ${fmt(p.nextAt.sub(s.run.coinsEarned))} more coins this run for your first ✨`
      : `${fmt(s.run.coinsEarned)} / ${fmt(BALANCE.prestige.retireMinRunCoins)} coins earned this run`;
  return (
    <button
      class={`retire-btn ${p.available ? 'ready' : ''} ${pulse ? 'pulse' : ''}`}
      aria-disabled={!p.available}
      title={title}
      onClick={() => {
        if (!p.available) return; // not `disabled`, so the progress tooltip still shows
        if (!s.settings.retirePulseSeen) driver.dispatch((g) => updateSettings(g, { retirePulseSeen: true }));
        if (s.settings.skipRetireConfirm) driver.dispatch((g) => retire(g));
        else retireDialogOpen.value = true;
      }}
    >
      {p.available ? (
        <>
          Retire{' '}
          <b>
            +{fmt(p.gs)} <Icon name="golden_spud" />
          </b>
          <span class="retire-next">next at {fmt(p.nextAt)}</span>
        </>
      ) : (
        <>
          Retire
          <span class="retire-progress">
            <span style={{ width: `${p.progress * 100}%` }} />
          </span>
        </>
      )}
    </button>
  );
}
