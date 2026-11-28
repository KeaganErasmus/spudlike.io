// §6 Skill Tree as data (schema §6.2). Node data: GDD v0.4 §6.3 (authoritative).
// Positions are the coder's choice (§6.3). v0.6 sectors: Automation ~0° (from Pocket Sprinkler),
// Varieties ~135° (from Farmer's Pride), Land ~270° (from Almanac Reader). Capstones are gates (§6.3), not bottlenecks.
import type { Effect } from '../core/types';
import { BALANCE } from './balance';

export type SkillCurrency = 'goldenSpuds' | 'coins' | 'eyes' | 'starch';

export interface SkillNode {
  id: string;
  name: string;
  flavor: string;
  ring: 0 | 1 | 2 | 3 | 4;
  /** angle in degrees (0 = up, clockwise), radius in ring units. */
  position: { angle: number; radius: number };
  /** Outward neighbour ids (§6.3 lists edges outward). Edges are undirected for the path rule. */
  connections: string[];
  maxLevel: number;
  /** cost(level) = base × growth^level, where level = current level. A 'coins' cost means the node is run-only (GDD v0.3). */
  cost: { currency: SkillCurrency; base: number; growth: number };
  effects: Effect[];
  /** Short human-readable effect description for tooltips. */
  effectText: string;
  /** The node's system doesn't exist yet: the tooltip says "(coming in a later update)" (§6.3). */
  inert?: boolean;
  /** Survives the Layer-2 reset (later). */
  eternal?: boolean;
  /** Owning this reveals the next ring. */
  revealsRing?: 1 | 2 | 3 | 4;
  capstone?: boolean;
}

export const ROOT_ID = 'first_spud';

const gs = (base: number, growth = 1) => ({ currency: 'goldenSpuds' as const, base, growth });
const coins = (base: number) => ({ currency: 'coins' as const, base, growth: 1 });

export const SKILL_NODES: SkillNode[] = [
  // ───────────── Ring 0: Down to Earth ─────────────
  {
    id: ROOT_ID,
    name: 'The First Spud',
    flavor: 'It all started with one potato. It always does.',
    ring: 0,
    position: { angle: 0, radius: 0 },
    connections: ['green_thumb', 'good_dirt', 'haggler', 'nest_egg', 'firm_grip'],
    maxLevel: 1,
    cost: gs(0),
    effects: [],
    effectText: 'Where it all begins. Free.',
  },
  {
    id: 'green_thumb',
    name: 'Green Thumb',
    flavor: 'Your thumb is, medically speaking, quite green.',
    ring: 0,
    position: { angle: 0, radius: 1.1 },
    connections: ['pocket_sprinkler'],
    maxLevel: 5,
    cost: gs(1, 2),
    effects: [{ kind: 'stat', stat: 'yieldMult', op: 'mul', value: 1.25 }],
    effectText: 'Yield ×1.25 per level',
  },
  {
    id: 'good_dirt',
    name: 'Good Dirt',
    flavor: "It's not just dirt. It's good dirt.",
    ring: 0,
    position: { angle: 90, radius: 1.1 },
    connections: ['night_shift', 'muscle_memory'],
    maxLevel: 5,
    cost: gs(1, 2),
    effects: [{ kind: 'stat', stat: 'growTime', op: 'mul', value: 0.9 }],
    effectText: 'Grow time ×0.9 per level',
  },
  {
    id: 'haggler',
    name: 'Haggler',
    flavor: '"Two coins? For THIS potato? Look at it."',
    ring: 0,
    position: { angle: 200, radius: 1.1 },
    connections: ['teenager_stand', 'bulk_discount'],
    maxLevel: 5,
    cost: gs(2, 2),
    effects: [{ kind: 'stat', stat: 'sellPriceMult', op: 'mul', value: 1.2 }],
    effectText: 'Sell price ×1.2 per level',
  },
  {
    id: 'nest_egg',
    name: 'Nest Egg',
    flavor: 'Grandma slipped some coins in your overalls.',
    ring: 0,
    position: { angle: 270, radius: 1.1 },
    connections: ['almanac_reader'],
    maxLevel: 3,
    cost: gs(2, 3),
    effects: [{ kind: 'stat', stat: 'startingCoins', op: 'add', value: 0, byLevel: [25, 100, 500] }],
    effectText: 'Start each run with 25 / 100 / 500 coins',
  },
  {
    id: 'firm_grip',
    name: 'Firm Grip',
    flavor: "You've stopped letting go of the hoe. Doctors are concerned.",
    ring: 0,
    position: { angle: 318, radius: 1.3 },
    connections: [],
    maxLevel: 3,
    cost: gs(2, 2),
    effects: [{ kind: 'stat', stat: 'holdRepeatMs', op: 'add', value: 0, byLevel: [...BALANCE.firmGripRepeatMs] }],
    effectText: 'Hold the mouse button to keep farming: repeats every 1 s / 0.5 s / 0.25 s',
  },
  {
    id: 'pocket_sprinkler',
    name: 'Pocket Sprinkler',
    flavor: 'Fits in a pocket. Somehow.',
    ring: 0,
    position: { angle: 0, radius: 2.3 },
    connections: ['farmhand_union'],
    maxLevel: 1,
    cost: gs(2),
    effects: [{ kind: 'stat', stat: 'sprinklerCount', op: 'add', value: 1 }],
    effectText: 'Start each run with 1 free sprinkler',
  },
  {
    id: 'night_shift',
    name: 'Night Shift',
    flavor: 'The potatoes grow while you sleep. Creepy, but profitable.',
    ring: 0,
    position: { angle: 62, radius: 2.3 },
    connections: [],
    maxLevel: 3,
    cost: gs(3, 2),
    effects: [
      { kind: 'unlock', feature: 'offline' },
      { kind: 'stat', stat: 'offlineEfficiency', op: 'add', value: 0.25 },
      { kind: 'stat', stat: 'offlineCapHours', op: 'add', value: 0, byLevel: [8, 8, 8] },
    ],
    effectText: 'Offline progress: 25% / 50% / 75% efficiency, up to 8 h',
    inert: true, // M3
  },
  {
    id: 'muscle_memory',
    name: 'Muscle Memory',
    flavor: 'Your hands remember the hoe.',
    ring: 0,
    position: { angle: 112, radius: 2.3 },
    connections: ['farmers_pride'],
    maxLevel: 3,
    cost: gs(4, 3),
    effects: [{ kind: 'stat', stat: 'keepToolLevel', op: 'add', value: 1 }],
    effectText: 'Keep Watering Can / Seed Bag / Hoe at level 1 / 2 / 3 after retiring',
  },
  {
    id: 'teenager_stand',
    name: 'Teenager at the Stand',
    flavor: 'Paid in potatoes. Mostly on their phone.',
    ring: 0,
    position: { angle: 165, radius: 2.3 },
    connections: ['farmers_pride'],
    maxLevel: 1,
    cost: gs(3),
    effects: [
      { kind: 'unlock', feature: 'autoSell' },
      { kind: 'stat', stat: 'autoSellRate', op: 'add', value: 0.1 },
    ],
    effectText: 'Unlocks Auto-Sell: sells 10% of potatoes above the reserve each second',
  },
  {
    id: 'bulk_discount',
    name: 'Bulk Discount',
    flavor: 'Buy one, buy another one.',
    ring: 0,
    position: { angle: 220, radius: 2.3 },
    connections: [],
    maxLevel: 1,
    cost: gs(2),
    effects: [{ kind: 'unlock', feature: 'buyMax' }],
    effectText: 'Adds a "Buy Max" button to upgrades',
  },
  {
    id: 'almanac_reader',
    name: 'Almanac Reader',
    flavor: 'The almanac says it will be a year.',
    ring: 0,
    position: { angle: 270, radius: 2.3 },
    connections: ['bigger_barn'],
    maxLevel: 1,
    cost: gs(8),
    effects: [{ kind: 'unlock', feature: 'almanacs' }],
    effectText: 'Unlocks Almanacs (run modifiers)',
    inert: true, // M4
  },
  {
    id: 'farmers_pride',
    name: "Farmer's Pride",
    flavor: 'You stand a little taller. Your potatoes notice.',
    ring: 0,
    position: { angle: 135, radius: 3.2 },
    connections: ['seed_catalogue'],
    maxLevel: 1,
    cost: gs(10),
    effects: [{ kind: 'stat', stat: 'gsGainMult', op: 'mul', value: 1.5 }],
    effectText: 'Golden Spud gain ×1.5. Reveals Ring 1',
    revealsRing: 1,
    capstone: true,
  },

  // ───────────── Ring 1: Agricultural Science ─────────────
  // Varieties branch (~95°)
  {
    id: 'seed_catalogue',
    name: 'Seed Catalogue',
    flavor: "Forty pages of potatoes. You've read it eleven times.",
    ring: 1,
    position: { angle: 133, radius: 4.5 },
    connections: ['crop_rotation', 'deep_roots'],
    maxLevel: 1,
    cost: gs(12),
    effects: [{ kind: 'unlock', feature: 'varieties' }],
    effectText: 'Unlocks Varieties and the seed selector',
    inert: true, // M4
  },
  {
    id: 'deep_roots',
    name: 'Deep Roots',
    flavor: 'The roots go down. Way down. Something down there says hi.',
    ring: 1,
    position: { angle: 112, radius: 5.6 },
    connections: ['county_fair'],
    maxLevel: 5,
    cost: gs(15, 1.8),
    effects: [{ kind: 'stat', stat: 'yieldMult', op: 'mul', value: 1.4 }],
    effectText: 'Yield ×1.4 per level',
  },
  {
    id: 'county_fair',
    name: 'County Fair Blue Ribbon',
    flavor: 'First prize in the Potato Division. You were the only entrant.',
    ring: 1,
    position: { angle: 102, radius: 6.8 },
    connections: [],
    maxLevel: 1,
    cost: coins(250_000),
    effects: [{ kind: 'stat', stat: 'sellPriceMult', op: 'mul', value: 2 }],
    effectText: 'Sell price ×2 this run',
  },
  {
    id: 'crop_rotation',
    name: 'Crop Rotation',
    flavor: 'The soil gets bored too.',
    ring: 1,
    position: { angle: 148, radius: 5.8 },
    connections: ['potato_phd'],
    maxLevel: 1,
    cost: gs(30),
    effects: [
      { kind: 'unlock', feature: 'cropRotation' },
      { kind: 'stat', stat: 'cropRotationBonus', op: 'add', value: 0.5 },
    ],
    effectText: 'A plot planted with a different variety than its last crop gets +50% yield',
    inert: true, // M4
  },
  // Automation branch (~135°)
  {
    id: 'farmhand_union',
    name: 'Union of Farmhands',
    flavor: 'Better pay, better hours, faster hoeing.',
    ring: 1,
    position: { angle: 0, radius: 4.5 },
    connections: ['sprinkler_mk2', 'morning_dew', 'combine_harvester'],
    maxLevel: 1,
    cost: gs(15),
    effects: [{ kind: 'stat', stat: 'farmhandInterval', op: 'mul', value: 0.5 }],
    effectText: 'Farmhands act 2× faster',
  },
  {
    id: 'morning_dew',
    name: 'Morning Dew',
    flavor: 'Free water, delivered daily by the sky.',
    ring: 1,
    position: { angle: 15, radius: 5.6 },
    connections: [],
    maxLevel: 3,
    cost: gs(15, 2),
    effects: [{ kind: 'stat', stat: 'dryGrowthMultiplier', op: 'add', value: 0.15 }],
    effectText: 'Dry crops grow faster: +0.15 dry growth speed per level (0.25 → 0.70)',
  },
  {
    id: 'sprinkler_mk2',
    name: 'Sprinkler Mk II',
    flavor: 'Now with 178% more spray.',
    ring: 1,
    position: { angle: 348, radius: 5.6 },
    connections: ['greenhouse'],
    maxLevel: 1,
    cost: gs(35),
    effects: [{ kind: 'stat', stat: 'sprinklerRadius', op: 'add', value: 1 }],
    effectText: 'Sprinkler radius +1 (5×5)',
  },
  {
    id: 'combine_harvester',
    name: 'Combine Harvester',
    flavor: 'Like a tractor, but it went to college.',
    ring: 1,
    position: { angle: 28, radius: 5.9 },
    connections: [],
    maxLevel: 1,
    cost: gs(45),
    effects: [{ kind: 'stat', stat: 'tractorRows', op: 'add', value: BALANCE.automation2.combineRows - 1 }],
    effectText: 'The tractor works 3 rows at once (needs a Tractor this run)',
  },
  {
    id: 'greenhouse',
    name: 'Greenhouse',
    flavor: 'Weather is something that happens to other farmers.',
    ring: 1,
    position: { angle: 345, radius: 6.8 },
    connections: ['potato_battery', 'crop_duster'],
    maxLevel: 1,
    cost: gs(60),
    effects: [{ kind: 'unlock', feature: 'weatherImmunity' }],
    effectText: 'Immune to negative weather events',
    inert: true, // M4
  },
  // Land branch (~170°)
  {
    id: 'bigger_barn',
    name: 'Bigger Barn',
    flavor: "You bought the neighbour's field. The neighbour is unclear on how.",
    ring: 1,
    position: { angle: 270, radius: 4.5 },
    connections: ['compost_heap', 'trinket_pockets'],
    maxLevel: 1,
    cost: gs(20),
    effects: [{ kind: 'stat', stat: 'fieldSizeMax', op: 'add', value: 3 }],
    effectText: 'Field Size max +3 (to 15×15)',
  },
  {
    id: 'compost_heap',
    name: 'Compost Heap',
    flavor: "Yesterday's peels, tomorrow's potatoes.",
    ring: 1,
    position: { angle: 256, radius: 5.8 },
    connections: ['mole_diplomacy'],
    maxLevel: 3,
    cost: gs(20, 2),
    effects: [{ kind: 'stat', stat: 'compostChance', op: 'add', value: 0.1 }],
    effectText: '+10% chance per level that a harvested plot replants itself for free',
    inert: true, // M4/M5 system
  },
  {
    id: 'trinket_pockets',
    name: 'Trinket Pockets',
    flavor: 'Overalls with more pockets than seems legal.',
    ring: 1,
    position: { angle: 287, radius: 5.6 },
    connections: [],
    maxLevel: 2,
    cost: gs(40, 2),
    effects: [{ kind: 'stat', stat: 'trinketSlots', op: 'add', value: 1 }],
    effectText: 'Trinket slots +1 per level',
    inert: true, // M4
  },
  {
    id: 'potato_phd',
    name: 'Potato PhD',
    flavor: 'Your thesis: "Potatoes: A Lot of Them."',
    ring: 1,
    position: { angle: 145, radius: 7.1 },
    connections: ['glow_spuds'],
    maxLevel: 1,
    cost: gs(150),
    effects: [{ kind: 'stat', stat: 'gsGainMult', op: 'mul', value: 2 }],
    effectText: 'Golden Spud gain ×2. Reveals Ring 2',
    revealsRing: 2,
    capstone: true,
  },

  // ───────────── Ring 2: Questionable Science ─────────────
  // Glow branch (~110°)
  {
    id: 'glow_spuds',
    name: 'Glow-Spuds',
    flavor: 'Perfectly safe. Please stop asking why they hum.',
    ring: 2,
    position: { angle: 145, radius: 8.3 },
    connections: ['spud_steroids', 'sentient_spuds'],
    maxLevel: 1,
    cost: gs(200),
    effects: [{ kind: 'unlock', feature: 'radioactive' }],
    effectText: 'Unlocks the Radioactive variety (mutates neighbouring crops on harvest)',
    inert: true, // M5
  },
  {
    id: 'spud_steroids',
    name: 'Very Enthusiastic Fertilizer',
    flavor: "It's not steroids. It's enthusiasm.",
    ring: 2,
    position: { angle: 128, radius: 9.6 },
    connections: [],
    maxLevel: 5,
    cost: gs(200, 2.2),
    effects: [{ kind: 'stat', stat: 'yieldMult', op: 'mul', value: 2 }],
    effectText: 'Yield ×2 per level',
  },
  {
    id: 'sentient_spuds',
    name: 'Sentient Spuds',
    flavor: 'They\'ve learned to plant themselves. They have not learned to stop.',
    ring: 2,
    position: { angle: 155, radius: 9.6 },
    connections: ['eyes_have_it'],
    maxLevel: 3,
    cost: gs(350, 2),
    effects: [{ kind: 'stat', stat: 'sentientChance', op: 'add', value: 0.05 }],
    effectText: 'Each Ready plot has a 5% chance per level, each second, to harvest and replant itself',
    inert: true, // M5
  },
  // Battery branch (~135°)
  {
    id: 'crop_duster',
    name: 'Crop-Duster Plane',
    flavor: 'The pilot is a potato. Nobody asked how.',
    ring: 2,
    position: { angle: 320, radius: 8.6 },
    connections: [],
    maxLevel: 3,
    cost: gs(400, 2.5),
    effects: [{ kind: 'stat', stat: 'cropDusterInterval', op: 'add', value: 0, byLevel: [...BALANCE.automation2.cropDusterIntervals] }],
    effectText: 'Every 30 / 20 / 10 s a plane waters one column and gives its growing crops +25% growth',
  },
  {
    id: 'potato_battery',
    name: 'Potato Battery',
    flavor: 'A potato powers a clock. A million potatoes power a farmhand.',
    ring: 2,
    position: { angle: 345, radius: 8.3 },
    connections: ['clone_vat', 'fry_pipeline'],
    maxLevel: 1,
    cost: gs(250),
    effects: [{ kind: 'unlock', feature: 'potatoBattery' }],
    effectText: 'Farmhands +1% speed per 1,000 stored potatoes (max +200%)',
    inert: true, // M5
  },
  {
    id: 'clone_vat',
    name: 'Clone Vat',
    flavor: 'Every potato is unique. Except these ones.',
    ring: 2,
    position: { angle: 332, radius: 9.6 },
    connections: [],
    maxLevel: 3,
    cost: gs(400, 2.5),
    effects: [{ kind: 'stat', stat: 'cloneRate', op: 'add', value: 0.01 }],
    effectText: 'Every 10 s, adds 1% of stored potatoes per level',
    inert: true, // M5
  },
  {
    id: 'fry_pipeline',
    name: 'Fry Pipeline',
    flavor: 'Why sell a potato when you can sell a fry?',
    ring: 2,
    position: { angle: 357, radius: 9.6 },
    connections: ['potato_lobbyist'],
    maxLevel: 1,
    cost: gs(800),
    effects: [{ kind: 'unlock', feature: 'fryPipeline' }],
    effectText: 'Auto-Sell turns potatoes into fries first: ×3 value',
    inert: true, // M5
  },
  {
    id: 'potato_lobbyist',
    name: 'Potato Lobbyist',
    flavor: 'Big Potato has entered the chat. It\'s you. You are Big Potato.',
    ring: 2,
    position: { angle: 5, radius: 10.8 },
    connections: [],
    maxLevel: 1,
    cost: coins(1_000_000_000),
    effects: [{ kind: 'stat', stat: 'sellPriceMult', op: 'mul', value: 5 }],
    effectText: 'Sell price ×5 this run',
  },
  // Mole branch (~160°)
  {
    id: 'mole_diplomacy',
    name: 'Mole Diplomacy',
    flavor: 'The moles agree to move the rocks in exchange for "tunnel rights".',
    ring: 2,
    position: { angle: 256, radius: 8.3 },
    connections: ['tuber_tunnels'],
    maxLevel: 1,
    cost: gs(600),
    effects: [{ kind: 'stat', stat: 'rockChance', op: 'mul', value: 0 }],
    effectText: 'No new rocks generate',
  },
  {
    id: 'tuber_tunnels',
    name: 'Tuber Tunnels',
    flavor: 'The moles left a whole second farm down there.',
    ring: 2,
    position: { angle: 256, radius: 9.8 },
    connections: [],
    maxLevel: 1,
    cost: gs(1500),
    effects: [{ kind: 'unlock', feature: 'tuberTunnels' }],
    effectText: 'Unlocks the underground second field',
    inert: true, // M5
  },
  {
    id: 'eyes_have_it',
    name: 'The Eyes Have It',
    flavor: "Every potato has eyes. Lately they've been watching you.",
    ring: 2,
    position: { angle: 155, radius: 11.0 },
    connections: [],
    maxLevel: 1,
    cost: gs(10_000),
    effects: [{ kind: 'unlock', feature: 'reincarnation' }],
    effectText: 'Unlocks Reincarnation (Layer 2). Reveals Ring 3',
    inert: true, // Layer 2
    revealsRing: 3,
    capstone: true,
  },
];

/** Ring display info (§6.1 colour themes). Radius bands are in ring units. Only rings with content are drawn. */
export const RINGS = [
  { ring: 0, name: 'Down to Earth', inner: 0, outer: 3.6, color: '#7a5a34', node: '#c9a46a' },
  { ring: 1, name: 'Agricultural Science', inner: 3.6, outer: 7.7, color: '#4f6f55', node: '#e8f2e0' },
  { ring: 2, name: 'Questionable Science', inner: 7.7, outer: 11.6, color: '#4c6b1c', node: '#b8ff5a' },
] as const;

/** The capstone that reveals each ring (for "Own X to reveal"). */
export function capstoneRevealing(ring: number): SkillNode | undefined {
  return SKILL_NODES.find((n) => n.revealsRing === ring);
}
