// The Game: state + cached stats + pending events. All mutation goes through functions in src/core.
import { BALANCE } from '../data/balance';
import { DEFAULT_VARIETY, VARIETIES, VARIETY_IDS, type VarietyId } from '../data/varieties';
import { UPGRADE_IDS } from '../data/upgrades';
import { createField, syncFieldSize } from './field';
import { num, ZERO } from './num';
import { computeStats } from './stats';
import type { GameEvent, GameState, Stats, UpgradeId } from './types';

export const SAVE_VERSION = 1;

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

function zeroUpgrades(): Record<UpgradeId, number> {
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
    upgrades: zeroUpgrades(),
    seedReserve: BALANCE.market.defaultSeedReserve,
    selectedVariety: DEFAULT_VARIETY,
    tool: 'auto',
    unlockedVarieties: VARIETY_IDS.filter((v) => VARIETIES[v].startsUnlocked),
    field: { minX: 0, minY: 0, size: 0, plots: {} },
    run: { timePlayed: 0, potatoesHarvested: ZERO, coinsEarned: ZERO },
    lifetime: { timePlayed: 0, potatoesHarvested: ZERO, coinsEarned: ZERO, retirements: 0 },
    settings: { numberFormat: 'standard', autosaveSeconds: BALANCE.save.autosaveSeconds, reduceMotion: false },
    lastSaved: now,
  };
  startRun(state, seed);
  return state;
}

/** Reset the run-scoped parts of state (§4.2, §5.1). Keeps meta progress and settings. */
export function startRun(state: GameState, seed: number): void {
  state.runSeed = seed >>> 0;
  state.rng = seed >>> 0;
  state.upgrades = zeroUpgrades();
  const stats = computeStats(state);
  state.potatoes = emptyPotatoes();
  state.potatoes[DEFAULT_VARIETY] = num(stats.startingPotatoes);
  state.coins = num(stats.startingCoins);
  state.selectedVariety = DEFAULT_VARIETY;
  state.field = createField(state, stats, stats.fieldSize);
  state.run = { timePlayed: 0, potatoesHarvested: ZERO, coinsEarned: ZERO };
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
