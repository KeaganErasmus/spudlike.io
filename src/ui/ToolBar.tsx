// §3.4 tool bar + §7 seed selector.
import { driver } from '../game/driver';
import { VARIETIES, type VarietyId } from '../data/varieties';
import { selectTool, selectVariety } from '../core/actions';
import type { Tool } from '../core/types';
import { fmt, useGame } from './hooks';
import { placingSprinkler } from '../game/uiState';
import { sprinklersInHand } from '../core/automation';

const TOOLS: Array<{ id: Tool; label: string; icon: string; key: string }> = [
  { id: 'auto', label: 'Auto', icon: '✋', key: 'Q' },
  { id: 'plant', label: 'Plant', icon: '🌱', key: '1' },
  { id: 'water', label: 'Water', icon: '💧', key: '2' },
  { id: 'harvest', label: 'Harvest', icon: '🧺', key: '3' },
];

export function ToolBar() {
  const g = useGame();
  const s = g.state;
  return (
    <footer class="toolbar">
      <div class="tools">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            class={`tool ${s.tool === t.id && !placingSprinkler.value ? 'active' : ''}`}
            onClick={() => {
              placingSprinkler.value = false;
              driver.dispatch((g) => selectTool(g, t.id));
            }}
            title={`${t.label} (${t.key})`}
          >
            <span class="tool-icon">{t.icon}</span>
            <span class="tool-label">{t.label}</span>
            <kbd>{t.key}</kbd>
          </button>
        ))}
        {g.stats.sprinklerCount > 0 && (
          <button
            class={`tool ${placingSprinkler.value ? 'active' : ''}`}
            disabled={!placingSprinkler.value && sprinklersInHand(g) <= 0}
            onClick={() => (placingSprinkler.value = !placingSprinkler.value)}
            title="Place a sprinkler (4). Drag a placed sprinkler to move it."
          >
            <span class="tool-icon">⛲</span>
            <span class="tool-label">Sprinkler ×{sprinklersInHand(g)}</span>
            <kbd>4</kbd>
          </button>
        )}
      </div>
      <label class="seed-select">
        <span>Seed:</span>
        <select
          value={s.selectedVariety}
          disabled={s.unlockedVarieties.length < 2}
          onChange={(e) => driver.dispatch((g) => selectVariety(g, (e.target as HTMLSelectElement).value as VarietyId))}
        >
          {s.unlockedVarieties.map((v) => (
            <option key={v} value={v}>
              {VARIETIES[v].name} ({fmt(s.potatoes[v].floor())})
            </option>
          ))}
        </select>
      </label>
    </footer>
  );
}
