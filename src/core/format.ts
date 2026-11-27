// §4.6 number display.
import { num, type Num, type NumLike } from './num';

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

export type NumberFormat = 'standard' | 'scientific';

/** Three significant digits: 1.23, 12.3, 123. */
function sig3(m: number): string {
  const eps = 1e-9; // guard float error such as 1.2299999 → 1.22
  if (m >= 100) return Math.floor(m + eps).toString();
  if (m >= 10) return (Math.floor(m * 10 + eps) / 10).toFixed(1);
  return (Math.floor(m * 100 + eps) / 100).toFixed(2);
}

function scientific(n: Num): string {
  let e = n.exponent;
  const m = n.mantissa;
  // floor to 2 decimals; guard 9.999 → 10.00
  let fm = Math.floor(m * 100 + 1e-9) / 100;
  if (fm >= 10) {
    fm = 1;
    e += 1;
  }
  return `${fm.toFixed(2)}e${e}`;
}

/**
 * Format a whole-number quantity (potatoes, coins). Fractions are floored for display.
 */
export function formatNum(v: NumLike, fmt: NumberFormat = 'standard'): string {
  const n = num(v);
  if (n.lt(0)) return '-' + formatNum(n.neg(), fmt);
  if (n.lt(1000)) return Math.floor(n.toNumber()).toString();
  if (fmt === 'scientific') return scientific(n);
  const e = n.exponent;
  const tier = Math.floor(e / 3);
  if (tier >= SUFFIXES.length) return scientific(n);
  const m = n.mantissa * Math.pow(10, e - tier * 3);
  return sig3(m) + SUFFIXES[tier];
}

/** Format a value that may be fractional and small (rates, multipliers). */
export function formatRate(v: number, fmt: NumberFormat = 'standard'): string {
  if (Math.abs(v) < 10) return (Math.round(v * 10) / 10).toString();
  return formatNum(v, fmt);
}

export function formatDuration(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}
