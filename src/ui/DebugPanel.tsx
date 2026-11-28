// §12.4 dev debug panel (dev builds only; toggle with `).
import { useState } from 'preact/hooks';
import { driver } from '../game/driver';
import { debugAddCoins, debugAddGoldenSpuds, debugAddPotatoes, debugEarnCoins, debugReadyAll } from '../core/debug';
import { useGame } from './hooks';

export function DebugPanel({ onClose }: { onClose: () => void }) {
  const g = useGame();
  const [, force] = useState(0);
  const setSpeed = (n: number) => {
    driver.speed = n;
    force((x) => x + 1);
  };
  return (
    <div class="debug">
      <div class="debug-head">
        <b>Debug</b>
        <button onClick={onClose}>×</button>
      </div>
      <div class="muted small">
        Run seed: {g.state.runSeed} · RNG: {g.state.rng}
      </div>
      <div class="row">
        {[100, 1e3, 1e6].map((n) => (
          <button key={n} onClick={() => driver.dispatch((g) => debugAddCoins(g, n))}>
            +{n.toLocaleString()} 🪙
          </button>
        ))}
      </div>
      <div class="row">
        {[10, 100, 1e4].map((n) => (
          <button key={n} onClick={() => driver.dispatch((g) => debugAddPotatoes(g, n))}>
            +{n.toLocaleString()} 🥔
          </button>
        ))}
      </div>
      <div class="row">
        <button onClick={() => driver.dispatch((g) => debugAddGoldenSpuds(g, 10))}>+10 ✨</button>
        <button onClick={() => driver.dispatch((g) => debugEarnCoins(g, 10_000))} title="Counts as earned this run">
          Earn 10K 🪙
        </button>
        <button onClick={() => driver.dispatch((g) => debugReadyAll(g))}>Ripen all</button>
      </div>
      <div class="row">
        Speed:
        {[1, 10, 100].map((n) => (
          <button key={n} class={driver.speed === n ? 'active' : ''} onClick={() => setSpeed(n)}>
            ×{n}
          </button>
        ))}
      </div>
      <div class="row">
        Skip:
        {[1, 5, 30].map((m) => (
          <button key={m} onClick={() => driver.skip(m * 60)}>
            {m} min
          </button>
        ))}
      </div>
      <div class="row">
        <button onClick={() => driver.hardReset()}>Reset game</button>
      </div>
    </div>
  );
}
