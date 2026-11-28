// §3.4 hold-to-farm (GDD v1.0: gated behind the Firm Grip node). Pure logic; the renderer feeds it time.
import type { Game } from './game';

/** Repeat interval in ms while the pointer is held, or null when holding doesn't repeat (no Firm Grip). */
export function holdRepeatInterval(g: Game): number | null {
  const ms = g.stats.holdRepeatMs;
  return ms > 0 ? ms : null;
}

/**
 * One press of the pointer. Each plot gets at most one action per window:
 * - Without Firm Grip there is a single window for the whole press (like the old once-per-drag rule).
 * - With Firm Grip a new window opens every `interval` ms, and the brush re-applies where the pointer is.
 */
export class HoldSession {
  window = new Set<string>();
  private nextRepeat: number;

  constructor(
    readonly interval: number | null,
    startMs: number,
  ) {
    this.nextRepeat = interval === null ? Infinity : startMs + interval;
  }

  /** Call regularly; returns true when a repeat is due (a new window has opened and the brush should re-apply). */
  poll(nowMs: number): boolean {
    if (this.interval === null || nowMs < this.nextRepeat) return false;
    // Skip missed repeats rather than bursting after a stall.
    this.nextRepeat = Math.max(this.nextRepeat + this.interval, nowMs + this.interval / 2);
    this.window = new Set();
    return true;
  }
}
