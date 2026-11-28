// §3.4 hotkeys (approved in GDD v0.2): Q = Auto, 1 = Plant, 2 = Water, 3 = Harvest, ` = debug panel (dev).
import { useEffect } from 'preact/hooks';
import { driver } from '../game/driver';
import { selectTool, updateSettings } from '../core/actions';
import type { Tool } from '../core/types';
import { channelOrient, placeMode, type PlaceMode } from '../game/uiState';
import { sprinklersInHand } from '../core/automation';
import { channelsInHand, scarecrowsInHand } from '../core/automation2';
import type { Game } from '../core/game';

const PLACE_KEYS: Record<string, [PlaceMode, (g: Game) => number]> = {
  '4': ['sprinkler', sprinklersInHand],
  '5': ['channel', channelsInHand],
  '6': ['scarecrow', scarecrowsInHand],
};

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
      if (e.key === 'Escape') placeMode.value = null;
      if (e.key.toLowerCase() === 'r' && placeMode.value === 'channel') {
        channelOrient.value = channelOrient.value === 'h' ? 'v' : 'h';
        return;
      }
      if (e.key.toLowerCase() === 'm') {
        const muted = !driver.game.state.settings.sfxMuted;
        driver.dispatch((g) => updateSettings(g, { sfxMuted: muted }));
        driver.bus.emit({ type: 'toast', text: muted ? 'Sound muted' : 'Sound on' });
        return;
      }
      const place = PLACE_KEYS[e.key];
      if (place) {
        const [mode, inHand] = place;
        placeMode.value = placeMode.value !== mode && inHand(driver.game) > 0 ? mode : null;
        return;
      }
      const tool = KEYS[e.key.toLowerCase()];
      if (tool) placeMode.value = null;
      if (tool) driver.dispatch((g) => selectTool(g, tool));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleDebug]);
}
