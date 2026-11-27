// Thin wrapper around break_infinity.js so the big-number library can be swapped later.
// Everything outside this file should import `Num` and the helpers from here, never the library directly.
import Decimal from 'break_infinity.js';

export type Num = Decimal;
export type NumLike = Decimal | number | string;

export const num = (v: NumLike): Num => new Decimal(v);
export const ZERO: Num = new Decimal(0);
export const ONE: Num = new Decimal(1);

export const isNum = (v: unknown): v is Num => v instanceof Decimal;

/** Serialise for saves. */
export const numToString = (n: Num): string => n.toString();
export const numFromString = (s: string): Num => new Decimal(s);

export const numMin = (a: NumLike, b: NumLike): Num => Decimal.min(a, b);
export const numMax = (a: NumLike, b: NumLike): Num => Decimal.max(a, b);

/** Clamp to a JS number (Infinity if too big). Use only for small counts like "how many to sell". */
export const toNumber = (n: Num): number => n.toNumber();
