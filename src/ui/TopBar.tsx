import { useEffect, useState } from 'preact/hooks';
import { driver } from '../game/driver';
import { VARIETY_IDS } from '../data/varieties';
import { ZERO } from '../core/num';
import { fmt, useGame } from './hooks';

export function TopBar() {
  const g = useGame();
  const s = g.state;
  const [sparkle, setSparkle] = useState(0);

  // §3.4 juice: coin sparkle on sell.
  useEffect(
    () =>
      driver.bus.on((e) => {
        if (e.type === 'sell') setSparkle((n) => n + 1);
      }),
    [],
  );

  const totalPotatoes = VARIETY_IDS.reduce((acc, v) => acc.add(s.potatoes[v]), ZERO);

  return (
    <header class="topbar">
      <div class="counter" title="Potatoes">
        <span class="icon">🥔</span>
        <span class="value">{fmt(totalPotatoes)}</span>
      </div>
      <div class="counter" title="Coins">
        <span class="icon coin-icon">
          🪙{sparkle > 0 && <span key={sparkle} class="sparkle" />}
        </span>
        <span class="value">{fmt(s.coins)}</span>
      </div>
      {s.goldenSpuds.gt(0) && (
        <div class="counter" title="Golden Spuds">
          <span class="icon">✨</span>
          <span class="value">{fmt(s.goldenSpuds)}</span>
        </div>
      )}
      <div class="spacer" />
      <div class="title">Spudlike</div>
    </header>
  );
}
