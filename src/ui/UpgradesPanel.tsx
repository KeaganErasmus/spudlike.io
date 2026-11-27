// §4.4 Upgrades panel: cards with name, level, current → next, cost; greyed when unaffordable; MAX; ??? teasers.
import { driver } from '../game/driver';
import { UPGRADES } from '../data/upgrades';
import { buyUpgrade, upgradeCost, upgradeMaxLevel, upgradeStatus } from '../core/actions';
import { computeStatsFor } from '../core/stats';
import { fmt, useGame } from './hooks';

export function UpgradesPanel() {
  const g = useGame();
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
        return (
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
            <div class="up-cost">{status === 'maxed' ? 'MAX' : `${fmt(upgradeCost(u.id, lvl))} 🪙`}</div>
          </button>
        );
      })}
    </div>
  );
}
