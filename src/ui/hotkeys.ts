// §3.4 hotkeys (approved in GDD v0.2): Q = Auto, 1 = Plant, 2 = Water, 3 = Harvest, ` = debug panel (dev).
import { useEffect } from 'preact/hooks';
import { driver } from '../game/driver';
import { selectTool, updateSettings } from '../core/actions';
import type { Tool } from '../core/types';
import { placingSprinkler } from '../game/uiState';
import { sprinklersInHand } from '../core/automation';

const KEYS: Record<string, Tool> = { q: 'auto', '1': 'plant', '2': 'water', '3': 'harvest' };

export function useHotkeys(toggleDebug: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '`' && import.meta.env.DEV) {
        toggleDebug();
        return;
      }
      if (e.key === 'Escape') placingSprinkler.value = false;
      if (e.key.toLowerCase() === 'm') {
        const muted = !driver.game.state.settings.sfxMuted;
        driver.dispatch((g) => updateSettings(g, { sfxMuted: muted }));
        driver.bus.emit({ type: 'toast', text: muted ? 'Sound muted' : 'Sound on' });
        return;
      }
      if (e.key === '4') {
        placingSprinkler.value = !placingSprinkler.value && sprinklersInHand(driver.game) > 0;
        return;
      }
      const tool = KEYS[e.key.toLowerCase()];
      if (tool) placingSprinkler.value = false;
      if (tool) driver.dispatch((g) => selectTool(g, tool));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleDebug]);
}
