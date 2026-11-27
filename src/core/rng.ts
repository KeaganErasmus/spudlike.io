// Seeded RNG (mulberry32). Its state is a single uint32 stored in GameState.rng so the sim is deterministic.
import type { GameState } from './types';

export function nextRandom(state: GameState): number {
  let t = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A fresh seed from outside the sim (only used when starting a new run). */
export function randomSeed(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}
