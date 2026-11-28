// The Game: state + cached stats + pending events. All mutation goes through functions in src/core.
import { BALANCE } from '../data/balance';
import { DEFAULT_VARIETY, VARIETIES, VARIETY_IDS, type VarietyId } from '../data/varieties';
import { UPGRADE_IDS } from '../data/upgrades';
import { createField, key, syncFieldSize } from './field';
import { nextRandom } from './rng';
import { num, ZERO } from './num';
import { computeStats } from './stats';
import type { GameEvent, GameState, RateWindow, RunStats, Stats, UpgradeId } from './types';

export const SAVE_VERSION = 8;

export interface Game {
  state: GameState;
  /** Derived from state; recompute with refreshStats() whenever a stat source changes. */
  stats: Stats;
  /** Events since the last drain. The driver drains these into the event bus. */
  events: GameEvent[];
}

export function emptyPotatoes(): Record<VarietyId, ReturnType<typeof num>> {
  return Object.fromEntries(VARIETY_IDS.map((v) => [v, ZERO])) as Record<VarietyId, ReturnType<typeof num>>;
}

export function defaultReserves(): Record<VarietyId, number> {
  return Object.fromEntries(VARIETY_IDS.map((v) => [v, BALANCE.market.defaultSeedReserve])) as Record<VarietyId, number>;
}

export function emptyRates(): RateWindow {
  return { coins: [], potatoes: [], curCoins: 0, curPotatoes: 0, acc: 0 };
}

export function emptyRun(): RunStats {
  return {
    coinNodes: {},
    timePlayed: 0,
    potatoesHarvested: ZERO,
    coinsEarned: ZERO,
    rates: emptyRates(),
    bestCoinsPerSec: 0,
    bestPotatoesPerSec: 0,
    autoSellAcc: 0,
  };
}

export function zeroUpgrades(): Record<UpgradeId, number> {
  return Object.fromEntries(UPGRADE_IDS.map((id) => [id, 0])) as Record<UpgradeId, number>;
}

/** A brand-new save (first launch / hard reset). */
export function newGameState(seed: number, now = 0): GameState {
  const state: GameState = {
    saveVersion: SAVE_VERSION,
    runSeed: seed >>> 0,
    rng: seed >>> 0,
    potatoes: emptyPotatoes(),
    coins: ZERO,
    goldenSpuds: ZERO,
    gsFraction: 0,
    upgrades: zeroUpgrades(),
    skills: {},
    seedReserve: defaultReserves(),
    selectedVariety: DEFAULT_VARIETY,
    unlockedVarieties: VARIETY_IDS.filter((v) => VARIETIES[v].startsUnlocked),
    field: { minX: 0, minY: 0, size: 0, plots: {} },
    run: emptyRun(),
    lifetime: { timePlayed: 0, potatoesHarvested: ZERO, coinsEarned: ZERO, retirements: 0, bestCoinsPerSec: 0, bestPotatoesPerSec: 0 },
    settings: {
      numberFormat: 'standard',
      autosaveSeconds: BALANCE.save.autosaveSeconds,
      reduceMotion: false,
      sfxVolume: 0.7,
      sfxMuted: false,
      skipRetireConfirm: false,
      retirePulseSeen: false,
    },
    lastSaved: now,
    phase: 'farming',
    lastRetirement: null,
    farmhands: [],
    tractor: null,
    channels: [],
    cropDuster: { timer: 0, col: 0 },
    // §3.6: the standard new state has no tutorial (the bot and tests start here); new players get beginTutorial().
    tutorialStep: 7,
    tutorialDone: true,
  };
  startRun(state, seed);
  return state;
}

/**
 * Reset the run-scoped parts of state and apply start-of-run effects (§4.2, §5.1, §5.1a step 5).
 * Keeps meta progress (GS, skills, lifetime stats, settings).
 */
export function startRun(state: GameState, seed: number): void {
  state.runSeed = seed >>> 0;
  state.rng = seed >>> 0;
  state.phase = 'farming';
  state.upgrades = zeroUpgrades();
  // Reset run state (incl. 🪙 coin nodes) before computing stats for the new run.
  state.run = emptyRun();
  state.farmhands = [];
  // §4.7: tractor and channels are run upgrades (reset on Retire); the crop-duster restarts at the left column.
  state.tractor = null;
  state.channels = [];
  let stats = computeStats(state);
  // Muscle Memory: tool levels start at max(0, keptLevel).
  const keep = Math.max(0, Math.floor(stats.keepToolLevel));
  if (keep > 0) {
    state.upgrades.wateringCan = keep;
    state.upgrades.seedBag = keep;
    state.upgrades.hoe = keep;
    stats = computeStats(state);
  }
  state.potatoes = emptyPotatoes();
  state.potatoes[DEFAULT_VARIETY] = num(stats.startingPotatoes); // + a starting potato bonus, if one ever exists (stat)
  state.coins = num(stats.startingCoins); // Nest Egg
  state.selectedVariety = DEFAULT_VARIETY;
  state.field = createField(state, stats, stats.fieldSize);
  state.cropDuster = { timer: 0, col: state.field.minX };
  // Pocket Sprinkler: free sprinklers (those that don't come from the Sprinklers upgrade) placed near the centre.
  for (let i = 0; i < stats.sprinklerCount; i++) placeStartingSprinkler(state);
}

/** Place a sprinkler on a random non-sprinkler plot within 1 tile of the field centre (§5.1a). */
function placeStartingSprinkler(state: GameState): void {
  const f = state.field;
  const c = f.minX + Math.floor((f.size - 1) / 2);
  const cy = f.minY + Math.floor((f.size - 1) / 2);
  const options: string[] = [];
  for (let y = cy - 1; y <= cy + 1; y++)
    for (let x = c - 1; x <= c + 1; x++) {
      const p = f.plots[key(x, y)];
      if (p && p.kind !== 'sprinkler') options.push(key(x, y));
    }
  if (options.length === 0) return;
  const k = options[Math.floor(nextRandom(state) * options.length)];
  f.plots[k] = { kind: 'sprinkler', fertile: f.plots[k].fertile };
}

export function createGame(state: GameState): Game {
  const g: Game = { state, stats: computeStats(state), events: [] };
  syncFieldSize(g.state, g.stats);
  return g;
}

export function refreshStats(g: Game): void {
  g.stats = computeStats(g.state);
  if (syncFieldSize(g.state, g.stats)) g.events.push({ type: 'field_grew', size: g.state.field.size });
}

export function drainEvents(g: Game): GameEvent[] {
  const out = g.events;
  g.events = [];
  return out;
}
