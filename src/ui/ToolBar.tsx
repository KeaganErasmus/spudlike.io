// §3.4 (v1.6) tool bar: placeables only, + §7 seed selector once varieties exist.
import { driver } from '../game/driver';
import { VARIETIES, type VarietyId } from '../data/varieties';
import { selectVariety } from '../core/actions';
import { fmt, useGame } from './hooks';
import { placeMode, type PlaceMode } from '../game/uiState';
import { sprinklersInHand } from '../core/automation';
import { channelsInHand, scarecrowsInHand } from '../core/automation2';
import type { Game } from '../core/game';

const PLACEABLES: Array<{ mode: PlaceMode; label: string; icon: string; key: string; owned: (g: Game) => number; inHand: (g: Game) => number; tip: string }> = [
  { mode: 'sprinkler', label: 'Sprinkler', icon: '⛲', key: '4', owned: (g) => g.stats.sprinklerCount, inHand: sprinklersInHand, tip: 'Place a sprinkler (4). Drag a placed sprinkler to move it.' },
  { mode: 'channel', label: 'Channel', icon: '〰', key: '5', owned: (g) => g.stats.channelCount, inHand: channelsInHand, tip: 'Dig a channel on a grid line (5). Wheel or R turns it. Drag a channel to move it.' },
  { mode: 'scarecrow', label: 'Scarecrow', icon: '🧑‍🌾', key: '6', owned: (g) => g.stats.scarecrowCount, inHand: scarecrowsInHand, tip: 'Place a Scarecrow Foreman (6). Drag it to move it.' },
];

export function ToolBar() {
  const g = useGame();
  const s = g.state;
  // §3.4 v1.6: only placeables you own (plus the seed selector once varieties exist); nothing to show → no bar.
  const owned = PLACEABLES.filter((p) => p.owned(g) > 0);
  const showSeeds = s.unlockedVarieties.length >= 2;
  if (!s.tutorialDone || (owned.length === 0 && !showSeeds)) return null; // §3.6: hidden during the tutorial
  return (
    <footer class="toolbar">
      <div class="tools">
        {owned.map((p) => (
          <button
            key={p.mode}
            class={`tool ${placeMode.value === p.mode ? 'active' : ''}`}
            disabled={placeMode.value !== p.mode && p.inHand(g) <= 0}
            onClick={() => (placeMode.value = placeMode.value === p.mode ? null : p.mode)}
            title={p.tip}
          >
            <span class="tool-icon">{p.icon}</span>
            <span class="tool-label">
              {p.label} ×{p.inHand(g)}
            </span>
            <kbd>{p.key}</kbd>
          </button>
        ))}
      </div>
      {showSeeds && (
        <label class="seed-select">
        <span>Seed:</span>
        <select
          value={s.selectedVariety}
          onChange={(e) => driver.dispatch((g) => selectVariety(g, (e.target as HTMLSelectElement).value as VarietyId))}
        >
          {s.unlockedVarieties.map((v) => (
            <option key={v} value={v}>
              {VARIETIES[v].name} ({fmt(s.potatoes[v].floor())})
            </option>
          ))}
        </select>
      </label>
      )}
    </footer>
  );
}
