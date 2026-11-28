// §4.7 Automation II (GDD v1.5): Tractor, Irrigation Channels, Scarecrow Foreman, Crop-Duster Plane. Pure and deterministic.
import { BALANCE } from '../data/balance';
import { getPlot, inField, isInteriorLine, isReady, key } from './field';
import type { Game } from './game';
import { harvestOne, plantOne, waterOne } from './actions';
import type { Field, GameState, Plot } from './types';

const A2 = BALANCE.automation2;

// ───────────────────────── Tractor (§4.7.1) ─────────────────────────

/** How many rows the tractor works at once: 1, or 3 with Combine Harvester. Always odd. */
export function tractorRows(g: Game): number {
  const r = Math.max(1, Math.floor(g.stats.tractorRows));
  return r % 2 === 1 ? r : r - 1;
}

/**
 * Snake path over the whole field: centre row 1 left → right, the next centre row right → left, and so on.
 * With 3-row coverage the centres step 3 rows at a time, and a final centre is added so the bottom rows are covered.
 */
export function snakePath(field: Field, rows: number): Array<[number, number]> {
  const half = (rows - 1) / 2;
  const maxY = field.minY + field.size - 1;
  const centres: number[] = [];
  for (let c = field.minY + half; c <= maxY - half; c += rows) centres.push(c);
  if (centres.length === 0) centres.push(field.minY + Math.floor((field.size - 1) / 2)); // field smaller than the combine
  else if (centres[centres.length - 1] + half < maxY) centres.push(maxY - half);
  const path: Array<[number, number]> = [];
  centres.forEach((cy, i) => {
    for (let k = 0; k < field.size; k++) {
      const x = i % 2 === 0 ? field.minX + k : field.minX + field.size - 1 - k;
      path.push([x, cy]);
    }
  });
  return path;
}

const pathKeyOf = (f: Field, rows: number) => `${f.minX},${f.minY},${f.size},${rows}`;

/** Current path (rebuilt when the field or row count changes). */
export function tractorPath(g: Game): Array<[number, number]> {
  return snakePath(g.state.field, tractorRows(g));
}

/**
 * One tractor visit to a plot: Harvest (Ready crop) → Plant (Soil, only above the reserve, selected variety) → Water (Dry crop).
 * Rocks, sprinklers and scarecrows are driven over without acting. Returns how many actions happened.
 */
export function tractorWorkPlot(g: Game, x: number, y: number): number {
  const s = g.state;
  let n = 0;
  const p = () => getPlot(s.field, x, y);
  const here = p();
  if (!here || here.kind === 'rock' || here.kind === 'sprinkler' || here.kind === 'scarecrow') return 0;
  if (here.kind === 'crop' && isReady(here) && harvestOne(g, x, y)) n++;
  if (g.stats.tractorPlant > 0 && p()?.kind === 'soil') {
    const v = s.selectedVariety;
    if (s.potatoes[v].floor().gt(s.seedReserve[v] ?? 0) && plantOne(g, x, y) === 'ok') n++;
  }
  const now = p();
  if (g.stats.tractorWater > 0 && now?.kind === 'crop' && !now.watered && now.progress < 1 && waterOne(g, x, y)) n++;
  return n;
}

function tractorEnter(g: Game, x: number, y: number): void {
  const t = g.state.tractor!;
  t.x = x;
  t.y = y;
  const half = (tractorRows(g) - 1) / 2;
  let n = 0;
  for (let dy = -half; dy <= half; dy++) if (inField(g.state.field, x, y + dy)) n += tractorWorkPlot(g, x, y + dy);
  if (n > 0) g.events.push({ type: 'farm_action', source: 'auto', count: n });
}

export function tickTractor(g: Game, dt: number): void {
  const speed = g.stats.tractorSpeed;
  const s = g.state;
  if (speed <= 0) {
    s.tractor = null;
    return;
  }
  const rows = tractorRows(g);
  const path = snakePath(s.field, rows);
  const L = path.length;
  const pk = pathKeyOf(s.field, rows);
  if (!s.tractor) {
    s.tractor = { pos: 0, x: path[0][0], y: path[0][1], pathKey: pk };
    tractorEnter(g, path[0][0], path[0][1]);
  } else if (s.tractor.pathKey !== pk) {
    // Field grew (or the combine was added): continue from the nearest point of the new path.
    const t = s.tractor;
    let best = 0;
    let bestD = Infinity;
    path.forEach(([x, y], i) => {
      const d = Math.abs(x - t.x) + Math.abs(y - t.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    t.pos = best;
    t.pathKey = pk;
  }
  const t = s.tractor;
  const before = Math.round(t.pos);
  t.pos += speed * dt;
  const after = Math.round(t.pos);
  // It acts when its centre enters a plot; coarse steps (catch-up) may cross several plots in one tick.
  for (let k = before + 1; k <= after && k - before <= L; k++) {
    const [x, y] = path[k % L];
    tractorEnter(g, x, y);
  }
  if (t.pos >= L) t.pos -= L * Math.floor(t.pos / L); // loop back to the first row
}

// ───────────────────────── Irrigation Channels (§4.7.2) ─────────────────────────

export function channelsInHand(g: Game): number {
  return Math.max(0, Math.floor(g.stats.channelCount) - g.state.channels.length);
}

const sameLine = (a: { orient: 'h' | 'v'; line: number }, b: { orient: 'h' | 'v'; line: number }) =>
  a.orient === b.orient && a.line === b.line;

export function placeChannel(g: Game, orient: 'h' | 'v', line: number): boolean {
  if (channelsInHand(g) <= 0 || !isInteriorLine(g.state.field, orient, line)) return false;
  if (g.state.channels.some((c) => sameLine(c, { orient, line }))) return false;
  g.state.channels.push({ orient, line });
  waterChannels(g);
  g.events.push({ type: 'farm_action', source: 'player', count: 1 });
  return true;
}

export function moveChannel(g: Game, index: number, orient: 'h' | 'v', line: number): boolean {
  const c = g.state.channels[index];
  if (!c || !isInteriorLine(g.state.field, orient, line)) return false;
  if (g.state.channels.some((o, i) => i !== index && sameLine(o, { orient, line }))) return false;
  if (sameLine(c, { orient, line })) return false;
  g.state.channels[index] = { orient, line };
  waterChannels(g);
  g.events.push({ type: 'farm_action', source: 'player', count: 1 });
  return true;
}

/** Keep every crop next to a channel watered (crossings are fine; channels span the whole field). */
export function waterChannels(g: Game): void {
  const s = g.state;
  if (s.channels.length === 0) return;
  const f = s.field;
  for (const c of s.channels) {
    for (const side of [c.line - 1, c.line]) {
      for (let i = 0; i < f.size; i++) {
        const x = c.orient === 'h' ? f.minX + i : side;
        const y = c.orient === 'h' ? side : f.minY + i;
        const p = f.plots[key(x, y)];
        if (p?.kind === 'crop' && !p.watered && p.progress < 1) p.watered = true;
      }
    }
  }
}


// ───────────────────────── Scarecrow Foreman (§4.7.3) ─────────────────────────

/** Is (x, y) within a Scarecrow Foreman's aura (Chebyshev radius 2 = 5×5)? */
export function scarecrowNear(g: Game, x: number, y: number): boolean {
  const r = A2.scarecrowRadius;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) if (getPlot(g.state.field, x + dx, y + dy)?.kind === 'scarecrow') return true;
  return false;
}

/** M4 hook: crows never land on plots a scarecrow covers. */
export const isCrowImmune = (g: Game, x: number, y: number): boolean => scarecrowNear(g, x, y);

export function placedObjects(state: GameState, kind: 'sprinkler' | 'scarecrow'): number {
  let n = 0;
  for (const k in state.field.plots) if (state.field.plots[k].kind === kind) n++;
  return n;
}

export function scarecrowsInHand(g: Game): number {
  return Math.max(0, Math.floor(g.stats.scarecrowCount) - placedObjects(g.state, 'scarecrow'));
}

const isEmptySoil = (p: Plot | undefined): p is Extract<Plot, { kind: 'soil' }> => p?.kind === 'soil';

export function placeScarecrow(g: Game, x: number, y: number): boolean {
  if (scarecrowsInHand(g) <= 0) return false;
  const k = key(x, y);
  const p = g.state.field.plots[k];
  if (!isEmptySoil(p)) return false;
  g.state.field.plots[k] = { kind: 'scarecrow', fertile: p.fertile };
  g.events.push({ type: 'farm_action', source: 'player', count: 1 });
  return true;
}

export function moveScarecrow(g: Game, fromX: number, fromY: number, toX: number, toY: number): boolean {
  const fk = key(fromX, fromY);
  const tk = key(toX, toY);
  const from = g.state.field.plots[fk];
  const to = g.state.field.plots[tk];
  if (from?.kind !== 'scarecrow' || !isEmptySoil(to) || fk === tk) return false;
  g.state.field.plots[fk] = { kind: 'soil', fertile: from.fertile, lastVariety: null };
  g.state.field.plots[tk] = { kind: 'scarecrow', fertile: to.fertile };
  g.events.push({ type: 'farm_action', source: 'player', count: 1 });
  return true;
}

// ───────────────────────── Crop-Duster Plane (§6.3) ─────────────────────────

/** Every cropDusterInterval seconds, water the next column and give its growing crops +25% progress. */
export function tickCropDuster(g: Game, dt: number): void {
  const interval = g.stats.cropDusterInterval;
  if (interval <= 0) return;
  const cd = g.state.cropDuster;
  const f = g.state.field;
  cd.timer += dt;
  let guard = 0;
  while (cd.timer >= interval && guard++ < 1000) {
    cd.timer -= interval;
    const col = cd.col >= f.minX && cd.col < f.minX + f.size ? cd.col : f.minX;
    for (let y = f.minY; y < f.minY + f.size; y++) {
      const p = f.plots[key(col, y)];
      if (p?.kind !== 'crop' || p.progress >= 1) continue;
      p.watered = true;
      const next = p.progress + A2.cropDusterGrowth;
      p.progress = next >= 1 - 1e-9 ? 1 : next;
    }
    g.events.push({ type: 'duster_pass', x: col });
    cd.col = col + 1 < f.minX + f.size ? col + 1 : f.minX; // cycle left → right
  }
}

