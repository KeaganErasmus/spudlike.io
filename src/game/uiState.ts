// UI-only reactive state shared between the renderer and the DOM UI (not saved).
import { signal } from '@preact/signals';

export interface HoverInfo {
  x: number; // plot coords
  y: number;
  screenX: number; // client px
  screenY: number;
}

export const hover = signal<HoverInfo | null>(null);

/** True when the OS asks for reduced motion (combined with the in-game setting by `reduceMotion()`). */
export const osReduceMotion = signal(
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
);

/** §4.5: the player is placing a sprinkler (next click on soil places it). */
export const placingSprinkler = signal(false);
