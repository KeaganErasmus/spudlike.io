// Field grid helpers: stable coordinates, terrain generation, brushes.
import { BALANCE } from '../data/balance';
import { nextRandom } from './rng';
import type { Channel, Field, GameState, Plot, Stats } from './types';

export const key = (x: number, y: number): string => `${x},${y}`;

export function getPlot(field: Field, x: number, y: number): Plot | undefined {
  return field.plots[key(x, y)];
}

export function inField(field: Field, x: number, y: number): boolean {
  return x >= field.minX && y >= field.minY && x < field.minX + field.size && y < field.minY + field.size;
}

/** Roll terrain for a newly created tile (§8.1). */
export function generateTile(state: GameState, stats: Stats): Plot {
  const rock = nextRandom(state) < stats.rockChance;
  const fertile = nextRandom(state) < stats.fertileChance;
  if (rock) return { kind: 'rock', fertile, hits: 0 };
  return { kind: 'soil', fertile, lastVariety: null };
}

/** Create an empty field of the given size at (0,0), generating terrain on every tile. */
export function createField(state: GameState, stats: Stats, size: number): Field {
  const field: Field = { minX: 0, minY: 0, size, plots: {} };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) field.plots[key(x, y)] = generateTile(state, stats);
  return field;
}

/**
 * Grow the field by one side length, keeping existing coordinates stable (GDD v0.2).
 * Alternates which corner it grows toward so the field expands outward roughly evenly.
 * Returns the new tiles' coordinates.
 */
export function growFieldOnce(state: GameState, stats: Stats): Array<[number, number]> {
  const f = state.field;
  const towardMax = (f.size - BALANCE.start.fieldSize) % 2 === 0;
  const newX = towardMax ? f.minX + f.size : f.minX - 1;
  const newY = towardMax ? f.minY + f.size : f.minY - 1;
  if (!towardMax) {
    f.minX -= 1;
    f.minY -= 1;
  }
  f.size += 1;
  const created: Array<[number, number]> = [];
  for (let i = 0; i < f.size; i++) {
    // New column at x = newX across all rows, new row at y = newY across all columns.
    const cells: Array<[number, number]> = [
      [newX, f.minY + i],
      [f.minX + i, newY],
    ];
    for (const [x, y] of cells) {
      const k = key(x, y);
      if (f.plots[k]) continue;
      f.plots[k] = generateTile(state, stats);
      created.push([x, y]);
    }
  }
  return created;
}

/** Bring the field up to stats.fieldSize. */
export function syncFieldSize(state: GameState, stats: Stats): boolean {
  let grew = false;
  while (state.field.size < stats.fieldSize) {
    growFieldOnce(state, stats);
    grew = true;
  }
  return grew;
}

/** Brush side length for a brush level (§4.4). Returns null for "whole field". */
export function brushSide(level: number): number | null {
  const sizes = BALANCE.brushSizes;
  const s = sizes[Math.min(Math.max(0, Math.floor(level)), sizes.length - 1)];
  return s === 'field' ? null : s;
}

/** Inclusive rectangle covered by a brush centred on (cx, cy), clipped to the field. */
export function brushRect(field: Field, level: number, cx: number, cy: number): { x0: number; y0: number; x1: number; y1: number } {
  const side = brushSide(level);
  let x0: number, y0: number, x1: number, y1: number;
  if (side === null) {
    x0 = field.minX;
    y0 = field.minY;
    x1 = field.minX + field.size - 1;
    y1 = field.minY + field.size - 1;
  } else {
    const back = Math.floor((side - 1) / 2);
    x0 = cx - back;
    y0 = cy - back;
    x1 = x0 + side - 1;
    y1 = y0 + side - 1;
  }
  return {
    x0: Math.max(x0, field.minX),
    y0: Math.max(y0, field.minY),
    x1: Math.min(x1, field.minX + field.size - 1),
    y1: Math.min(y1, field.minY + field.size - 1),
  };
}

export function isReady(p: Plot): boolean {
  return p.kind === 'crop' && p.progress >= 1;
}

// ───────────── §4.7.2 irrigation channels (on grid lines) ─────────────

/** A channel line is valid only strictly inside the field (never on the outer border). */
export function isInteriorLine(field: Field, orient: 'h' | 'v', line: number): boolean {
  const min = orient === 'h' ? field.minY : field.minX;
  return line > min && line < min + field.size;
}

/** Plots on both sides of the channel: rows line-1 and line ('h') or columns line-1 and line ('v'). */
export function channelWaters(channels: Channel[], x: number, y: number): boolean {
  for (const c of channels) {
    const v = c.orient === 'h' ? y : x;
    if (v === c.line - 1 || v === c.line) return true;
  }
  return false;
}
