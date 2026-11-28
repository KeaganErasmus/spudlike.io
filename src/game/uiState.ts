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

/** §4.5 / §4.7: what the next click places (null = farming). */
export type PlaceMode = 'sprinkler' | 'channel' | 'scarecrow';
export const placeMode = signal<PlaceMode | null>(null);
/** §3.6 tutorial: the centre plot's on-screen box (client px), published by the field renderer for Grandma's bubble. */
export interface TutorialAnchor {
  x: number; // centre
  y: number;
  size: number; // tile side
}
export const tutorialAnchor = signal<TutorialAnchor | null>(null);

/** §4.7.2 orientation for placing a channel (wheel or R switches). */
export const channelOrient = signal<'h' | 'v'>('h');
