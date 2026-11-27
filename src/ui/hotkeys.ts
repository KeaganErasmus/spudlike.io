// §3.4 hotkeys (approved in GDD v0.2): Q = Auto, 1 = Plant, 2 = Water, 3 = Harvest, ` = debug panel (dev).
import { useEffect } from 'preact/hooks';
import { driver } from '../game/driver';
import { selectTool } from '../core/actions';
import type { Tool } from '../core/types';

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
      const tool = KEYS[e.key.toLowerCase()];
      if (tool) driver.dispatch((g) => selectTool(g, tool));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleDebug]);
}
