// §4.4 Upgrades panel: cards with name, level, current → next, cost; greyed when unaffordable; MAX; ??? teasers.
import { driver } from '../game/driver';
import { UPGRADES } from '../data/upgrades';
import { buyMaxUpgrade, buyUpgrade, upgradeCost, upgradeMaxLevel, upgradeStatus } from '../core/actions';
import { unlockedFeatures } from '../core/skills';
import { computeStatsFor } from '../core/stats';
import { fmt, useGame } from './hooks';
import { Icon } from './Icon';

export function UpgradesPanel() {
  const g = useGame();
  const buyMax = unlockedFeatures(g.state).has('buyMax');
  return (
    <div class="upgrades">
      {UPGRADES.map((u) => {
        const status = upgradeStatus(g, u.id);
        if (status === 'locked') {
          return (
            <div key={u.id} class="card upgrade locked">
              <div class="up-name">???</div>
              <div class="muted small">Keep farming to find out.</div>
            </div>
          );
        }
        const lvl = g.state.upgrades[u.id];
        const max = upgradeMaxLevel(g, u.id);
        const now = u.show(g.stats);
        const next = status === 'maxed' ? null : u.show(computeStatsFor(g.state, { ...g.state.upgrades, [u.id]: lvl + 1 }));
        const maxLabel = Number.isFinite(max) ? `${lvl}/${max}` : `Lv ${lvl}`;
        const card = (
          <button
            key={u.id}
            class={`card upgrade ${status}`}
            disabled={status !== 'buyable'}
            onClick={() => driver.dispatch((g) => buyUpgrade(g, u.id))}
          >
            <div class="up-head">
              <span class="up-name">{u.name}</span>
              <span class="up-level">{maxLabel}</span>
            </div>
            <div class="muted small">{u.desc}</div>
            <div class="up-effect">
              {now}
              {next && (
                <>
                  {' '}
                  → <b>{next}</b>
                </>
              )}
            </div>
            <div class="up-cost">
              {status === 'maxed' ? (
                'MAX'
              ) : (
                <>
                  {fmt(upgradeCost(u.id, lvl))} <Icon name="coin" />
                </>
              )}
            </div>
          </button>
        );
        if (!buyMax) return card;
        // Bulk Discount (§6.3): a Buy Max button next to each card.
        return (
          <div key={u.id} class="upgrade-row">
            {card}
            <button class="buy-max" disabled={status !== 'buyable'} onClick={() => driver.dispatch((g) => buyMaxUpgrade(g, u.id))}>
              Max
            </button>
          </div>
        );
      })}
    </div>
  );
}
