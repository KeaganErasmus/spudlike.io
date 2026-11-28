// Versioned saves (§12.2). Num values are stored as strings; migrations upgrade old saves step by step.
import { VARIETY_IDS } from '../data/varieties';
import { BALANCE } from '../data/balance';
import { UPGRADE_IDS } from '../data/upgrades';
import { emptyPotatoes, newGameState, SAVE_VERSION } from './game';
import { numFromString, numToString, isNum } from './num';
import type { GameState } from './types';

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/** Tag used to mark serialised big numbers. */
const NUM_TAG = '$n';

function encode(v: unknown): Json {
  if (isNum(v)) return { [NUM_TAG]: numToString(v) };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === 'object') {
    const out: { [k: string]: Json } = {};
    for (const [k, val] of Object.entries(v)) out[k] = encode(val);
    return out;
  }
  if (typeof v === 'number' && !Number.isFinite(v)) return null;
  return v as Json;
}

function decode(v: Json): unknown {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    const keys = Object.keys(v);
    if (keys.length === 1 && keys[0] === NUM_TAG) return numFromString(v[NUM_TAG] as string);
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) out[k] = decode(val);
    return out;
  }
  return v;
}

/**
 * migrations[n] upgrades a decoded save from version n to n+1.
 * Add one function per saveVersion bump; never edit old ones.
 */
const migrations: Record<number, (s: Record<string, unknown>) => void> = {
  // v1 → v2: Skill Tree ownership (permanent) and 🪙 coin nodes (run-only).
  1: (s) => {
    s.skills = {};
    const run = (s.run ?? {}) as Record<string, unknown>;
    run.coinNodes = {};
    s.run = run;
  },
  // v2 → v3: Seed Reserve becomes per variety (GDD v0.4 §4.3). The old single value applies to every variety.
  2: (s) => {
    const old = typeof s.seedReserve === 'number' ? s.seedReserve : 10;
    s.seedReserve = Object.fromEntries(VARIETY_IDS.map((v) => [v, old]));
  },
  // v3 → v4: Retire (phase, last retirement), rates/best rates, farmhands, auto-sell, retire settings.
  // Missing fields are filled by fillDefaults(); only structural changes go here.
  3: (s) => {
    s.phase = 'farming';
    s.lastRetirement = null;
    s.farmhands = [];
  },
  // v4 → v5 (GDD v0.8): ✨ from all-time coins. L_before is derived (lifetime coins − this run's coins),
  // so existing lifetime totals carry over; only the fractional carry is new.
  4: (s) => {
    s.gsFraction = 0;
  },
  // v5 → v6 (GDD v1.2 balance pass #2): upgrade caps were lowered; clamp levels above the new max.
  // v6 → v7 (GDD v1.5 Automation II): tractor, irrigation channels, crop-duster state.
  6: (s) => {
    s.tractor = null;
    s.channels = [];
    const field = (s.field ?? {}) as { minX?: number };
    s.cropDuster = { timer: 0, col: field.minX ?? 0 };
  },
  // v7 → v8 (GDD v1.6 + v1.7): farming is always Auto, so the saved active tool is gone;
  // existing saves never see the first-time tutorial.
  7: (s) => {
    delete s.tool;
    s.tutorialDone = true;
    s.tutorialStep = 7;
  },
  5: (s) => {
    const ups = (s.upgrades ?? {}) as Record<string, number>;
    const skills = (s.skills ?? {}) as Record<string, number>;
    for (const [id, lvl] of Object.entries(ups)) {
      const max = staticUpgradeMax(id, skills);
      if (typeof lvl === 'number' && lvl > max) ups[id] = max;
    }
  },
};

/** Upgrade max level from the save alone (no stats yet): fixed caps, and Field Size from fieldSizeMax incl. Bigger Barn. */
function staticUpgradeMax(id: string, skills: Record<string, number>): number {
  if (id === 'fieldSize') return BALANCE.field.baseMaxSize - BALANCE.start.fieldSize + ((skills.bigger_barn ?? 0) > 0 ? 3 : 0);
  const u = (BALANCE.upgrades as Record<string, { maxLevel?: number }>)[id];
  return u?.maxLevel ?? Infinity;
}

export function serialize(state: GameState): string {
  return JSON.stringify(encode(state));
}

export class SaveError extends Error {}

export function deserialize(text: string): GameState {
  let raw: Json;
  try {
    raw = JSON.parse(text) as Json;
  } catch {
    throw new SaveError('Save data is not valid JSON.');
  }
  const s = decode(raw) as Record<string, unknown>;
  if (!s || typeof s !== 'object' || typeof s.saveVersion !== 'number') throw new SaveError('Not a Spudlike save.');
  if (s.saveVersion > SAVE_VERSION) throw new SaveError(`Save is from a newer version (${s.saveVersion}).`);
  while ((s.saveVersion as number) < SAVE_VERSION) {
    const v = s.saveVersion as number;
    const m = migrations[v];
    if (!m) throw new SaveError(`No migration from save version ${v}.`);
    m(s);
    s.saveVersion = v + 1;
  }
  return fillDefaults(s as unknown as GameState);
}

/** Tolerate saves missing newly added fields (e.g. a new variety or upgrade) by filling defaults. */
function fillDefaults(s: GameState): GameState {
  const d = newGameState(s.runSeed ?? 1);
  const out: GameState = { ...d, ...s };
  out.potatoes = { ...emptyPotatoes(), ...s.potatoes };
  for (const v of VARIETY_IDS) if (!out.potatoes[v]) out.potatoes[v] = d.potatoes[v];
  out.upgrades = { ...d.upgrades, ...s.upgrades };
  for (const id of UPGRADE_IDS) if (typeof out.upgrades[id] !== 'number') out.upgrades[id] = 0;
  out.seedReserve = { ...d.seedReserve, ...s.seedReserve };
  out.settings = { ...d.settings, ...s.settings };
  out.run = { ...d.run, ...s.run };
  out.run.rates = { ...d.run.rates, ...(s.run?.rates ?? {}) };
  out.lifetime = { ...d.lifetime, ...s.lifetime };
  return out;
}

// Export strings are base64 of the JSON (UTF-8 safe).
export function toExportString(state: GameState): string {
  const bytes = new TextEncoder().encode(serialize(state));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function fromExportString(text: string): GameState {
  let json: string;
  try {
    const bin = atob(text.trim());
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    json = new TextDecoder().decode(bytes);
  } catch {
    throw new SaveError('That does not look like an exported save.');
  }
  return deserialize(json);
}
