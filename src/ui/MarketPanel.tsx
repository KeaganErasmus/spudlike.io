// §4.3 Market.
import { driver } from '../game/driver';
import { VARIETIES } from '../data/varieties';
import { buySeeds, seedCost, sell, sellableAboveReserve, sellPrice, setSeedReserve } from '../core/actions';
import { formatRate } from '../core/format';
import { fmt, useGame } from './hooks';

export function MarketPanel() {
  const g = useGame();
  const s = g.state;
  const v = s.selectedVariety;
  const have = s.potatoes[v].floor();
  const price = sellPrice(g, v);
  const cost = seedCost(g, v);
  const aboveReserve = sellableAboveReserve(g, v);
  const nf = s.settings.numberFormat;

  return (
    <div class="market">
      <section class="card">
        <h3>
          Sell {VARIETIES[v].name}
          <span class="muted small"> · {formatRate(price, nf)} 🪙 each</span>
        </h3>
        <p class="muted small">You have {fmt(have)} 🥔</p>
        <div class="row">
          <button disabled={have.lt(1)} onClick={() => driver.dispatch((g) => sell(g, v, 1))}>
            Sell 1
          </button>
          <button disabled={have.lt(1)} onClick={() => driver.dispatch((g) => sell(g, v, 10))}>
            Sell 10
          </button>
          <button class="primary" disabled={aboveReserve.lt(1)} onClick={() => driver.dispatch((g) => sell(g, v, 'all'))}>
            Sell All ({fmt(aboveReserve)})
          </button>
        </div>
        <label class="reserve">
          <span>
            Keep <b>{s.seedReserve[v]}</b> {VARIETIES[v].name} for planting
          </span>
          <input
            type="range"
            min={0}
            max={200}
            step={1}
            value={Math.min(200, s.seedReserve[v])}
            onInput={(e) => driver.dispatch((g) => setSeedReserve(g, v, Number((e.target as HTMLInputElement).value)))}
          />
        </label>
        <p class="muted small">Sell All never goes below this reserve. Sell 1 and Sell 10 ignore it.</p>
      </section>

      <section class="card">
        <h3>
          Buy seed potatoes
          <span class="muted small"> · {formatRate(cost, nf)} 🪙 each</span>
        </h3>
        <div class="row">
          <button disabled={s.coins.lt(cost)} onClick={() => driver.dispatch((g) => buySeeds(g, v, 1))}>
            Buy 1
          </button>
          <button disabled={s.coins.lt(cost)} onClick={() => driver.dispatch((g) => buySeeds(g, v, 10))}>
            Buy 10
          </button>
        </div>
      </section>
    </div>
  );
}
