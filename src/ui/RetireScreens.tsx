// §5.1a steps 2–3: the Retire confirm dialog and the Retirement party screen.
import { useMemo, useState } from 'preact/hooks';
import { driver } from '../game/driver';
import { retire, retirePreview } from '../core/prestige';
import { updateSettings } from '../core/actions';
import { formatDuration, formatRate } from '../core/format';
import { osReduceMotion } from '../game/uiState';
import { fmt, useGame } from './hooks';
import { partyOpen, retireDialogOpen } from './uiSignals';

export function RetireDialog() {
  const g = useGame();
  const [dontAsk, setDontAsk] = useState(false);
  if (!retireDialogOpen.value) return null;
  const p = retirePreview(g);
  const close = () => (retireDialogOpen.value = false);
  return (
    <div class="modal-backdrop" onClick={close}>
      <div class="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <h2>Retire and start a new farm?</h2>
        <div class="retire-cols">
          <div>
            <h4>You gain</h4>
            <div class="big-gain">+{fmt(p.gs)} ✨ Golden Spuds</div>
          </div>
          <div>
            <h4>Resets</h4>
            <ul>
              <li>Coins and potatoes</li>
              <li>Upgrades</li>
              <li>The field (a new farm)</li>
              <li>🪙 coin-priced skills</li>
            </ul>
          </div>
          <div>
            <h4>You keep</h4>
            <ul>
              <li>✨ Golden Spuds</li>
              <li>Your Skill Tree</li>
              <li>Lifetime stats and settings</li>
            </ul>
          </div>
        </div>
        <label class="dont-ask">
          <input type="checkbox" checked={dontAsk} onChange={(e) => setDontAsk((e.target as HTMLInputElement).checked)} />
          Don't ask again
        </label>
        <div class="row modal-actions">
          <button onClick={close}>Keep farming</button>
          <button
            class="primary"
            disabled={!p.available}
            onClick={() => {
              driver.dispatch((g) => {
                if (dontAsk) updateSettings(g, { skipRetireConfirm: true });
                retire(g);
              });
              close();
            }}
          >
            Retire
          </button>
        </div>
      </div>
    </div>
  );
}

export function RetirementParty({ onContinue }: { onContinue: () => void }) {
  const g = useGame();
  const r = g.state.lastRetirement;
  const reduce = osReduceMotion.value || g.state.settings.reduceMotion;
  // Potato confetti (§5.1): random but stable for this render.
  const confetti = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.8,
        dur: 1.6 + Math.random() * 1.4,
        rot: Math.random() * 720 - 360,
        size: 18 + Math.random() * 18,
        emoji: i % 6 === 0 ? '✨' : '🥔',
      })),
    [],
  );
  if (!partyOpen.value || !r) return null;
  const nf = g.state.settings.numberFormat;
  return (
    <div class="party">
      {!reduce && (
        <div class="confetti" aria-hidden="true">
          {confetti.map((c, i) => (
            <span
              key={i}
              style={{
                left: `${c.left}%`,
                fontSize: `${c.size}px`,
                animationDelay: `${c.delay}s`,
                animationDuration: `${c.dur}s`,
                '--rot': `${c.rot}deg`,
              }}
            >
              {c.emoji}
            </span>
          ))}
        </div>
      )}
      <div class="party-card">
        <div class="party-kicker">Retirement party</div>
        <h1>Farm #{r.farmNumber} retires!</h1>
        <div class="party-gs">+{fmt(r.gsGained)} ✨</div>
        <table class="party-stats">
          <tbody>
            <tr>
              <td>Time farming</td>
              <td>{formatDuration(r.timePlayed)}</td>
            </tr>
            <tr>
              <td>Potatoes harvested</td>
              <td>{fmt(r.potatoesHarvested)} 🥔</td>
            </tr>
            <tr>
              <td>Coins earned</td>
              <td>{fmt(r.coinsEarned)} 🪙</td>
            </tr>
            <tr>
              <td>Best coins/sec</td>
              <td>{formatRate(r.bestCoinsPerSec, nf)}</td>
            </tr>
            <tr>
              <td>Run seed</td>
              <td class="muted">{r.runSeed}</td>
            </tr>
          </tbody>
        </table>
        <button
          class="primary big"
          onClick={() => {
            partyOpen.value = false;
            onContinue();
          }}
        >
          Spend Golden Spuds →
        </button>
      </div>
    </div>
  );
}
