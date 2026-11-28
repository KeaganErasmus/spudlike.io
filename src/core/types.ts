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
  | 'rockHitsToClear'
  /** Muscle Memory: tool upgrade levels kept after Retire (M3). */
  | 'keepToolLevel'
  // v0.4 Ring 1–2 stats
  | 'cropRotationBonus'
  | 'compostChance'
  | 'sentientChance'
  | 'cloneRate'
  /** §3.4 v1.0: hold-to-farm repeat interval in ms; 0 = holding doesn't repeat (no Firm Grip). */
  | 'holdRepeatMs'
  // §4.7 Automation II (v1.5)
  /** Tractor speed in plots/s; 0 = no tractor. */
  | 'tractorSpeed'
  /** Tractor attachments as 0/1 flags (the Harvester comes with the tractor). */
  | 'tractorPlant'
  | 'tractorWater'
  /** Rows the tractor works at once (1, or 3 with Combine Harvester). */
  | 'tractorRows'
  | 'channelCount'
  | 'scarecrowCount'
  /** Crop-Duster Plane interval in seconds; 0 = no plane. */
  | 'cropDusterInterval';

export type Stats = Record<StatId, number>;

export type FeatureId =
  | 'autoSell'
  | 'almanacs'
  | 'varieties'
  | 'buyMax'
  | 'offline'
  | 'cropRotation'
  | 'weatherImmunity'
  | 'radioactive'
  | 'potatoBattery'
  | 'fryPipeline'
  | 'tuberTunnels'
  | 'reincarnation';

/** §6.2 effect schema, shared by upgrades, skill nodes, almanacs, trinkets. Values are per level. */
export type Effect =
  | {
      kind: 'stat';
      stat: StatId;
      op: 'add' | 'mul';
      /** Applied once per level. */
      value: number;
      /** Optional explicit total at each level (index = level - 1), for non-linear nodes like Nest Egg 25/100/500. Overrides `value`. */
      byLevel?: number[];
    }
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
  | 'farmhands'
  // §4.7 Automation II (v1.5)
  | 'tractor'
  | 'seeder'
  | 'waterTank'
  | 'tractorEngine'
  | 'channels'
  | 'scarecrows';

/** §3.2 plot contents. A crop with progress >= 1 is Ready. */
export type Plot =
  | { kind: 'soil'; fertile: boolean; lastVariety: VarietyId | null }
  | { kind: 'rock'; fertile: boolean; hits: number }
  | { kind: 'sprinkler'; fertile: boolean }
  /** §4.7.3 Scarecrow Foreman: occupies a plot like a sprinkler. */
  | { kind: 'scarecrow'; fertile: boolean }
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
  /** §11 v1.1: sound effects volume 0..1 (default 0.7) and mute. */
  sfxVolume: number;
  sfxMuted: boolean;
  /** §5.1a: "Don't ask again" on the Retire confirm dialog. */
  skipRetireConfirm: boolean;
  /** §5.1a: the Retire button pulses only the first time it becomes available. */
  retirePulseSeen: boolean;
}

export interface RunStats {
  /** 🪙 coin-priced skill nodes bought this run (GDD v0.3: run-only, reset on Retire). id → level. */
  coinNodes: Record<string, number>;
  timePlayed: number; // seconds
  potatoesHarvested: Num;
  coinsEarned: Num;
  /** §4.6 rolling 10 s rates: per-second buckets (oldest first) plus the current partial second. */
  rates: RateWindow;
  bestCoinsPerSec: number;
  bestPotatoesPerSec: number;
  /** §4.5 Auto-Sell runs once per second. */
  autoSellAcc: number;
}

export interface RateWindow {
  coins: number[];
  potatoes: number[];
  curCoins: number;
  curPotatoes: number;
  acc: number;
}

/** §4.5 farmhand: position is where it last acted (for the hop animation); timer counts down to its next action. */
export interface Farmhand {
  x: number;
  y: number;
  timer: number;
}

/**
 * §4.7.1 tractor. `pos` is a continuous position along the snake path (cell index units, wraps at the end).
 * `x, y` is the plot it last entered, used to resume from the nearest point when the path is rebuilt.
 */
export interface TractorState {
  pos: number;
  x: number;
  y: number;
  /** Field shape + row width the path was built for; a change means "rebuild and resume". */
  pathKey: string;
}

/**
 * §4.7.2 a channel on a grid line. 'h' = horizontal line between rows line-1 and line;
 * 'v' = vertical line between columns line-1 and line. It spans the whole field and extends with it.
 */
export interface Channel {
  orient: 'h' | 'v';
  line: number;
}

/** §5.1a summary shown on the Retirement party screen. */
export interface RetirementSummary {
  farmNumber: number;
  timePlayed: number;
  potatoesHarvested: Num;
  coinsEarned: Num;
  bestCoinsPerSec: number;
  runSeed: number;
  gsGained: Num;
}

export interface LifetimeStats {
  timePlayed: number;
  potatoesHarvested: Num;
  coinsEarned: Num;
  retirements: number;
  bestCoinsPerSec: number;
  bestPotatoesPerSec: number;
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
  /** §5.1 v0.8: fractional ✨ carried between retirements (0..1). */
  gsFraction: number;
  upgrades: Record<UpgradeId, number>;
  /** Permanent skill nodes bought with Golden Spuds (and later Eyes/Starch). id → level. The root is implicitly owned. */
  skills: Record<string, number>;
  /** §4.3 (v0.4): Seed Reserve is set per variety. */
  seedReserve: Record<VarietyId, number>;
  selectedVariety: VarietyId;
  unlockedVarieties: VarietyId[];
  field: Field;
  run: RunStats;
  lifetime: LifetimeStats;
  settings: Settings;
  /** Wall-clock ms of last save, for offline progress later. */
  lastSaved: number;
  /** §5.1a: 'betweenRuns' after Retire until Start New Farm (survives reloads). */
  phase: 'farming' | 'betweenRuns';
  lastRetirement: RetirementSummary | null;
  /** §4.5 farmhands hired this run. */
  farmhands: Farmhand[];
  /** §4.7.1 the tractor (null until bought this run). */
  tractor: TractorState | null;
  /** §4.7.2 irrigation channels on interior grid lines (absolute coordinates). */
  channels: Channel[];
  /** §6.3 Crop-Duster Plane: time since the last pass and the next column (absolute x). */
  cropDuster: { timer: number; col: number };
  /** §3.6 (v1.7) first-time tutorial: current step (1–7) and whether it's finished or skipped. */
  tutorialStep: number;
  tutorialDone: boolean;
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
  | { type: 'skill_bought'; id: string; level: number }
  | { type: 'grandma' }
  | { type: 'retire'; gs: Num }
  | { type: 'new_farm'; farmNumber: number }
  | { type: 'farmhand_act'; index: number; x: number; y: number; action: Action }
  | { type: 'sprinkler_placed'; x: number; y: number }
  | { type: 'auto_sell'; coins: Num }
  | { type: 'duster_pass'; x: number }
  /**
   * §11 v1.1: one per brush application (or sprinkler place/move) that changed at least one plot.
   * `source` tells a player action from automation (farmhands); audio plays only for 'player'.
   */
  | { type: 'farm_action'; source: 'player' | 'auto'; count: number }
  | { type: 'field_grew'; size: number }
  | { type: 'tutorial_step'; step: number }
  | { type: 'tutorial_done'; skipped: boolean };

export type Action = 'plant' | 'water' | 'harvest';
