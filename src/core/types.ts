// Shared core types. No DOM / Pixi imports anywhere in src/core.
import type { Num } from './num';
import type { VarietyId } from '../data/varieties';

/** §12.3 stats. Every gameplay number is one of these. */
export type StatId =
  | 'fieldSize'
  | 'fieldSizeMax'
  | 'plantBrush'
  | 'waterBrush'
  | 'harvestBrush'
  | 'yieldPerHarvest'
  | 'yieldMult'
  | 'growTime'
  | 'dryGrowthMultiplier'
  | 'sellPriceMult'
  | 'seedPotatoCost'
  | 'sprinklerCount'
  | 'sprinklerRadius'
  | 'farmhandCount'
  | 'farmhandInterval'
  | 'autoSellRate'
  | 'offlineEfficiency'
  | 'offlineCapHours'
  | 'gsGainMult'
  | 'startingCoins'
  | 'startingPotatoes'
  | 'trinketSlots'
  | 'rockChance'
  | 'fertileChance'
  | 'rockHitsToClear';

export type Stats = Record<StatId, number>;

export type FeatureId = 'autoSell' | 'almanacs' | 'varieties' | 'buyMax' | 'offline';

/** §6.2 effect schema, shared by upgrades, skill nodes, almanacs, trinkets. Values are per level. */
export type Effect =
  | { kind: 'stat'; stat: StatId; op: 'add' | 'mul'; value: number }
  | { kind: 'unlock'; feature: FeatureId };

export type UpgradeId =
  | 'fieldSize'
  | 'wateringCan'
  | 'seedBag'
  | 'hoe'
  | 'fertilizer'
  | 'tilledSoil'
  | 'marketStall'
  | 'sprinklers'
  | 'farmhands';

/** §3.2 plot contents. A crop with progress >= 1 is Ready. */
export type Plot =
  | { kind: 'soil'; fertile: boolean; lastVariety: VarietyId | null }
  | { kind: 'rock'; fertile: boolean; hits: number }
  | {
      kind: 'crop';
      fertile: boolean;
      variety: VarietyId;
      progress: number; // 0..1
      watered: boolean;
      lastVariety: VarietyId | null;
    };

/** Field with stable integer coordinates (§3.1, GDD v0.2): growth adds tiles around the edge, never moves existing ones. */
export interface Field {
  /** Top-left coordinate of the square. Can go negative as the field grows outward. */
  minX: number;
  minY: number;
  size: number;
  /** Keyed by `${x},${y}`. */
  plots: Record<string, Plot>;
}

export interface Settings {
  numberFormat: 'standard' | 'scientific';
  autosaveSeconds: number;
  reduceMotion: boolean;
}

export interface RunStats {
  timePlayed: number; // seconds
  potatoesHarvested: Num;
  coinsEarned: Num;
}

export interface LifetimeStats {
  timePlayed: number;
  potatoesHarvested: Num;
  coinsEarned: Num;
  retirements: number;
}

/** The single serialisable game state (§12.2). */
export interface GameState {
  saveVersion: number;
  /** Seed this run was generated from (shown on the Retirement screen). */
  runSeed: number;
  /** Current RNG state (mulberry32). */
  rng: number;
  potatoes: Record<VarietyId, Num>;
  coins: Num;
  goldenSpuds: Num;
  upgrades: Record<UpgradeId, number>;
  seedReserve: number;
  selectedVariety: VarietyId;
  /** Active tool (saved so the game resumes exactly, §12.5). */
  tool: Tool;
  unlockedVarieties: VarietyId[];
  field: Field;
  run: RunStats;
  lifetime: LifetimeStats;
  settings: Settings;
  /** Wall-clock ms of last save, for offline progress later. */
  lastSaved: number;
}

/** Events emitted by the core for juice, toasts and (later) audio (§11). */
export type GameEvent =
  | { type: 'plant'; x: number; y: number; variety: VarietyId }
  | { type: 'water'; x: number; y: number }
  | { type: 'harvest'; x: number; y: number; variety: VarietyId; amount: number }
  | { type: 'rock_hit'; x: number; y: number; cleared: boolean }
  | { type: 'out_of_seed' }
  | { type: 'sell'; variety: VarietyId; amount: Num; coins: Num }
  | { type: 'buy'; what: 'seed' | UpgradeId; level?: number }
  | { type: 'unlock'; what: string }
  | { type: 'grandma' }
  | { type: 'field_grew'; size: number };

export type Action = 'plant' | 'water' | 'harvest';
export type Tool = 'auto' | Action;
