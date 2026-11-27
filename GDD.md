# SPUDLIKE — Game Design Document

> **Working title:** *Spudlike* (a potato roguelike). Easy to change later.
> **Version:** 0.3 · **Date:** 2026-11-28
> **Roles:** Designer = the `potato-farming-f7` session · Coder = the `potato-farming-e9` session · Final say = the user
> **Status:** Ready for implementation of Milestones M0–M1. Later milestones are designed in less detail and will be refined as we playtest.

---

## 0. How to use this document (designer ↔ coder agreement)

1. **This file is the single source of truth for design.** If the code and the GDD disagree, either the code is wrong or the GDD needs updating. Raise it; don't quietly diverge.
2. **All balance numbers are first-pass.** They go in one data file (`src/data/balance.ts`, see §12) so we can tune without touching logic. Expect them to change.
3. **The coder doesn't invent design.** If something isn't specified, ask the designer and keep working on other things meanwhile. Small implementation details (exact pixel sizes, animation timing, internal naming) are the coder's call.
4. **The designer doesn't dictate implementation details** beyond §12. The coder may push back on the tech choices, with reasons.
5. **Changes are logged** in the Changelog (§15) with a version bump.
6. Anything marked **[OPEN]** needs a decision from the user before it is built.

---

## 1. Vision

**One-liner:** You are a potato farmer. You grow potatoes and sell potatoes. Then it gets weird.

**The fantasy:** You start with five potatoes and a patch of dirt, clicking every plant by hand. Hours later you run a multiversal tuber empire, your potatoes have founded a religion, and you might *be* a potato. It is always about growing and selling potatoes. The absurdity escalates; the core verb never changes.

**Genre:** Incremental (number go up) with roguelite structure:
- **Incremental:** exponential growth, automation that takes over manual work, layered prestige, no ending. The numbers can always go up.
- **Roguelite:** each run is a fresh, partly randomised farm (terrain, events, run modifiers and run-only trinkets). Permanent meta-progression (the Skill Tree) carries over between runs. The player **chooses** when to prestige; runs never fail.

**Design pillars**
1. **Satisfying clicks first.** Planting, watering and harvesting by hand must feel good (juice, pops, numbers) before automation exists, because automation is only rewarding if the manual work was satisfying.
2. **Every prestige changes something.** A prestige should unlock a new mechanic or a new kind of decision, not only a bigger multiplier.
3. **Escalating absurdity, consistent logic.** Ideas get sillier as the tree expands outward, but each one is a clear mechanical rule.
4. **Readable at a glance.** Simple 2D art and clear numbers. The player always knows what to click next and what the next goal is.

**Target platforms:** Web browser (desktop and mobile/touch) and desktop app (Windows first; macOS/Linux welcome).

**Tone guideline:** Wholesome, silly and self-aware. **No jokes about real tragedies** (e.g. historical famines) or real people or brands.

---

## 2. Core gameplay loop

```
        ┌──────────── manual early / automated later ────────────┐
        ▼                                                         │
   PLANT (costs 1 potato) ──► WATER ──► GROW (timer) ──► HARVEST (+N potatoes)
                                                              │
                         ┌────────────────────────────────────┤
                         ▼                                    ▼
                   KEEP as seed                        SELL at Market ──► COINS
                                                              │
                         Buy UPGRADES (reset each run) ◄──────┤
                         Buy coin-priced Skill nodes  ◄───────┘
                                                              │
               RETIRE (voluntary prestige) ──► GOLDEN SPUDS ──► SKILL TREE (permanent)
```

**Key tension: seed or sell?** Planting uses one potato from your inventory as a seed potato, as in real potato farming. Every potato you sell is one you can't plant. Early on this is the main decision. Automation later handles it through the **Seed Reserve** setting (§4.5).

### 2.1 Session-scale loops
| Loop | Length | What the player does |
|---|---|---|
| Micro | 1–15 s | Click and drag across tiles; watch crops pop |
| Short | 1–5 min | Buy the next upgrade; expand the field; place a sprinkler |
| Run | 15–60 min (early) | Build the farm up to the point where retiring is worth it |
| Meta | Many runs | Grow the Skill Tree outward into absurd tiers; reach new prestige layers |

---

## 3. The Field

### 3.1 Grid
- A top-down square grid of **plots**. Starts at **3×3**. Grows with the *Field Size* upgrade up to **12×12** in the base game; the Skill Tree can push it further.
- The field is centred on screen and scales to fit the window. Tiles must stay ≥ 32 px on mobile; past that, the field becomes pannable and zoomable.

### 3.2 Plot states
| State | Visual | Next click (Auto tool) |
|---|---|---|
| **Soil** (empty) | brown tilled square | Plant (needs ≥ 1 potato) |
| **Planted – Dry** | seed mound, pale soil | Water |
| **Growing – Watered** | dark wet soil + sprout → leafy → flowering | *(nothing; tooltip shows time left)* |
| **Growing – Dry** | as above but pale soil, slow | Water |
| **Ready** | flowering plant that bounces gently; small potato peeking out | Harvest |
| **Rock** (terrain, §8.1) | grey stone | Clear (3 clicks; one Hoe swing clears it outright) |
| **Sprinkler** | sprinkler object | *(not plantable; click to pick up and move it)* |

### 3.3 Growth rules
- Each planted plot has `progress` from 0 to 1 and a boolean `watered`.
- **Watered plots grow at full speed. Dry plots grow at 25% speed** (`dryGrowthMultiplier = 0.25`). Watering is valuable but not strictly required, so the game never soft-locks.
- One watering lasts the rest of that crop's growth. Watering resets on harvest.
- Base grow time: **12 s** (watered).
- On reaching `progress = 1`, the plot becomes **Ready**. Ready crops **don't rot** in the base game (an Almanac modifier may change this).
- Harvest gives `yieldPerHarvest` potatoes (base **3**) and returns the plot to Soil.
- **Fractional yields** (e.g. Fertile ×1.5 → 4.5): the sim keeps the fractional remainder internally per variety, and the UI displays `floor`. Nothing is lost to rounding.

### 3.2a Rocks and the Hoe
- Clearing rocks is part of the **Harvest action**. The Harvest tool, or Auto when pointer-down lands on a rock, hits every rock inside the harvest brush, and so does a drag locked to Harvest.
- **Hoe level 0:** each hit takes 1 of 3 HP; the rock is cleared on the 3rd hit. **Hoe level ≥ 1:** one hit clears it.
- A cleared rock becomes Soil.

### 3.2b Field growth
When Field Size increases, the grid grows outward and is re-centred on screen. **Existing plots keep their contents** (crops, sprinklers, terrain). Terrain (§8.1) is generated **only on the new tiles**.

### 3.4 Interaction (click tiles directly)
- **Tool bar** (bottom): `Auto` (default) · `Plant` · `Water` · `Harvest`. Hotkeys: `Q` = Auto, `1` = Plant, `2` = Water, `3` = Harvest. In dev builds, `` ` `` toggles the debug panel.
- **Auto tool:** the action is decided by the state of the plot under the cursor **at pointer-down** (see §3.2). It stays **locked for the whole drag**, like a paint mode. So dragging from a Ready plot harvests everything Ready along the path and ignores other plots.
- **Brush:** each action has its own brush size from its upgrade (Seed Bag, Watering Can, Hoe; §4). The brush is a square centred on the cursor. Show a faint brush outline on hover (desktop).
- **Drag-painting** works with mouse and touch. Each plot is affected at most once per drag.
- Planting stops when potatoes run out. Show a gentle "Out of seed potatoes!" hint near the cursor.
- **Juice:** on harvest, a floating `+3 🥔` number and a small squash-and-stretch pop. On sell, a coin sparkle on the coin counter. Animations are short (≤ 300 ms) and must never block input.

### 3.5 Anti-softlock
If the player has **0 potatoes, no planted plots and fewer coins than one Seed Potato**, Grandma mails them **1 free potato** (small toast: "Grandma sent a potato. She believes in you."). Fully automatic.

---

## 4. Economy and run upgrades (coins; reset on Retire)

### 4.1 Currencies
| Currency | Icon idea | Earned by | Spent on | Resets on Retire? |
|---|---|---|---|---|
| **Potatoes** (per variety) | 🥔 | Harvesting | Planting; selling | Yes |
| **Coins** | 🪙 | Selling potatoes | Run upgrades; coin-priced skill nodes | Yes |
| **Golden Spuds** | ✨🥔 | Retiring | Skill Tree | No |
| *Potato Eyes* (Layer 2, later) | 👁 | Reincarnating | Ring 3 nodes | Layer 2 only |
| *Starch* (Layer 3, later) | ⚪ | The Big Mash | Ring 4 nodes | Layer 3 only |

### 4.2 Starting state (each run)
- Potatoes: **5** (Yukon Gold) · Coins: **0** · Field: **3×3** · All upgrades at level 0.
- Skill Tree effects can change any of these.

### 4.3 Market
- **Sell potatoes:** base **1 coin** per potato (×variety price ×multipliers). Buttons: `Sell 1`, `Sell 10`, `Sell All (above reserve)`.
- **Buy Seed Potato:** **2 coins** each (`Buy 1`, `Buy 10`). This is mainly a fallback, and later the way to get a new variety's first seeds.
- **Seed Reserve slider:** "Keep N potatoes for planting." `Sell All` and Auto-Sell never go below it. Default 10. `Sell 1` and `Sell 10` are deliberate manual choices, so they **ignore** the reserve.

### 4.4 Run upgrades (first-pass numbers)
Cost formula: `cost(level) = baseCost × growth^level` (level = current level, so the first purchase costs `baseCost`).

**Brush progression** (used by Seed Bag, Watering Can and Hoe): level 0 = 1×1 → 1 = 2×2 → 2 = 3×3 → 3 = 4×4 → 4 = 5×5 → 5 = 7×7 → 6 = whole field.

| Upgrade | Effect per level | Max level | Base cost | Growth |
|---|---|---|---|---|
| **Field Size** | +1 grid side (3×3 → 12×12) | 9 | 25 | ×3.5 |
| **Watering Can** | Water brush (progression above) | 6 | 10 | ×6 |
| **Seed Bag** ("seed distribution") | Plant brush | 6 | 15 | ×6 |
| **Hoe** | Harvest brush; also clears Rocks in one swing | 6 | 20 | ×6 |
| **Fertilizer** | +1 base yield per harvest | 20 | 40 | ×1.9 |
| **Tilled Soil** | Grow time ×0.9 (multiplicative), floor 1 s | 15 | 30 | ×2.2 |
| **Market Stall** | Sell price ×1.15 (multiplicative) | ∞ | 50 | ×2.0 |
| **Sprinklers** | +1 sprinkler to place (§4.5) | 10 | 200 | ×2.5 |
| **Farmhands** | +1 farmhand (§4.5) | 10 | 750 | ×2.2 |

Upgrades are shown in an **Upgrades** panel as cards: name, level, current → next effect, cost. A card is greyed out when unaffordable and shows "MAX" when maxed. Locked upgrades (Sprinklers until 100 coins earned this run; Farmhands until Field Size ≥ 2) appear as "???" teasers.

### 4.5 Automation (inside a run)
- **Sprinklers:** placed on a plot (that plot can no longer grow crops). They **auto-water every planted plot in the 8 tiles around them** (radius 1, i.e. 3×3), the moment a seed is planted there. Drag a sprinkler to move it. This adds a small spatial puzzle: cover the most tiles with the fewest sprinklers.
- **Farmhands:** each farmhand takes **1 action every 2.0 s** on the highest-priority plot: **Harvest Ready > Water Dry > Plant Soil** (planting only while potatoes > Seed Reserve). Show them as small figures that hop to their target plot. They are visual only, so the logic must not depend on animation.
- **Auto-Sell** (Skill Tree, Ring 0): every second, sells X% of potatoes above the Seed Reserve.

### 4.6 Number display
- Under 1,000: plain integer. Then `1.23K, 45.6M, 7.89B, T, Qa, Qi, Sx, Sp, Oc, No, Dc`, then scientific `1.23e36`.
- A setting to switch to always-scientific.
- Show **rates** in the top bar: potatoes/sec and coins/sec (rolling 10 s average).

---

## 5. Prestige: Retiring (Layer 1)

### 5.1 Retire
- Voluntary. The player can **Retire** once they've earned **≥ 10,000 coins in the current run** (lifetime coins earned this run, not current balance).
- **Golden Spuds gained:** `GS = floor( sqrt(runCoinsEarned / 1000) × gsMultiplier )`
  - 10K → 3 · 100K → 10 · 1M → 31 · 100M → 316 · 1T → 31,622
- The Retire button always shows a live preview: "**Retire now: +7 ✨ (next ✨ at 64.0K coins)**".
- **Resets:** potatoes, coins, run upgrades, **🪙 coin-priced skill nodes**, field (regenerated with a new seed), sprinklers, farmhands, trinkets, Almanac.
- **Keeps:** Golden Spuds, Skill Tree, lifetime stats, settings, unlocked varieties (the knowledge stays; the seeds don't).
- **Flavour:** a short "Retirement party" screen with run stats (time, potatoes harvested, coins earned, best potatoes/sec), a confetti shower of potatoes, then the Skill Tree opens, then "Start new farm".

### 5.2 Prestige layers (the "door to interesting things")
Each layer resets the one below it and introduces a **new rule**, not only a new multiplier.

| Layer | Action | Currency | Unlocked by | New rule it introduces |
|---|---|---|---|---|
| 1 | **Retire** | Golden Spuds | 10K coins in a run | The Skill Tree (Rings 0–2) |
| 2 | **Reincarnate** | Potato Eyes 👁 | Ring 2 capstone *"The Eyes Have It"* | You come back as your own grandchild. Resets GS and Rings 0–2 (except nodes marked **Eternal**). Unlocks Ring 3 (Cosmic) and a **second field** (the Moon). |
| 3 | **The Big Mash** | Starch ⚪ | Ring 3 capstone *"Event Horizon Hash Browns"* | The universe is mashed and re-formed. Resets Layer 2. Unlocks Ring 4 (Metaphysical) and **Multiverse Farms**: several parallel fields running under different physics rules. |
| ∞ | — | — | Ring 4 capstone *"The Spudularity"* | Infinite repeatable nodes. The game never ends; the numbers keep going up. |

Layers 2 and 3 are **designed at outline level only** and get detailed after we playtest Layer 1.

---

## 6. The Skill Tree (permanent meta-progression)

### 6.1 Structure
- A **radial tree**. The centre node is *"The First Spud"* (free and owned from the start). **Rings** expand outward, and each ring is a step up in absurdity.
- Each ring has its own colour theme: earthy brown/green → lab green/white → toxic glow → cosmic purple/starfield → eldritch gold.
- A node is buyable when **at least one connected inner node is owned** (path-based) and the player can afford it. Unreachable nodes beyond the frontier appear as silhouettes, with "???" until they're adjacent to an owned node. This curiosity is a core motivator.
- Nodes can have multiple levels (e.g. 0/5). Cost scales per level.
- The view is pannable and zoomable (mouse drag and wheel; touch pinch). Hovering or tapping a node shows a tooltip with name, flavour text, effect, cost and level.
- **Coin-priced nodes** (marked 🪙; user decision, v0.3): a few nodes cost **coins** rather than Golden Spuds, and their effect **lasts only for the current run**. They reset on Retire and have to be bought again next run. They give a mid-run power spike and a reason to come back to the tree during a run. Rules:
  - A 🪙 node is **buyable** when it's connected to an owned Golden Spud node, the same path rule as other nodes. Once bought it shows as "owned this run", with a distinct look (e.g. a coin-gold ring).
  - 🪙 nodes are always **leaf nodes**: no other node connects outward through them, so resetting them never cuts off part of the tree.
  - The tree is reachable mid-run from the Skills tab. Buying a 🪙 node never resets anything.

### 6.2 Node data schema (for the coder)
```ts
interface SkillNode {
  id: string;                    // 'green_thumb'
  name: string;                  // 'Green Thumb'
  flavor: string;                // one silly line
  ring: 0 | 1 | 2 | 3 | 4;
  position: { angle: number; radius: number };   // layout on the radial tree
  connections: string[];         // neighbour node ids (undirected edges)
  maxLevel: number;
  cost: { currency: 'goldenSpuds' | 'coins' | 'eyes' | 'starch'; base: number; growth: number };
  effects: Effect[];             // applied per level
  eternal?: boolean;             // survives Layer-2 reset
}
type Effect =
  | { kind: 'stat'; stat: StatId; op: 'add' | 'mul'; value: number }   // value per level
  | { kind: 'unlock'; feature: FeatureId };                            // one-time flag
```
All gameplay numbers come from a **stat system** (§12.3), so most nodes are pure data.

### 6.3 Ring 0: Down to Earth (cost 1–10 ✨)
Sensible farm improvements and quality of life. Buying most of Ring 0 should take about 3–6 runs.

| Node | Lv | Effect | Cost (base, growth) |
|---|---|---|---|
| Green Thumb | 5 | Yield ×1.25 per level | 1, ×2 |
| Good Dirt | 5 | Grow time ×0.9 per level | 1, ×2 |
| Nest Egg | 3 | Start each run with 25 / 100 / 500 coins | 2, ×3 |
| Teenager at the Stand | 1 | **Unlock Auto-Sell** (10%/s above reserve) | 3 |
| Pocket Sprinkler | 1 | Start each run with 1 free sprinkler | 2 |
| Muscle Memory | 3 | Keep Watering Can / Seed Bag / Hoe at level 1 / 2 / 3 after retiring | 4, ×3 |
| Night Shift | 3 | **Offline progress**: 25% / 50% / 75% efficiency, cap 8 h | 3, ×2 |
| Bulk Discount | 1 | "Buy Max" button on upgrades | 2 |
| Haggler | 5 | Sell price ×1.2 per level | 2, ×2 |
| Almanac Reader | 1 | **Unlock Almanacs** (run modifiers, §8.2) | 8 |
| Ring 0 capstone: **Farmer's Pride** | 1 | Golden Spud gain ×1.5; reveals Ring 1 | 10 |

### 6.4 Ring 1: Agricultural Science (cost 10–150 ✨)
Real-ish farming, pushed a bit too far.

| Node | Effect |
|---|---|
| **Seed Catalogue** | Unlocks **Varieties** (§7) and the seed selector in the tool bar |
| Crop Rotation | A plot gets +50% yield if planted with a different variety than its last crop |
| Union of Farmhands | Farmhands act 2× faster |
| Sprinkler Mk II | Sprinkler radius 2 (5×5) |
| Compost Heap | 10% / 20% / 30% chance a harvested plot instantly replants itself for free |
| Bigger Barn | Field Size max +3 (to 15×15) |
| Greenhouse | Immune to negative weather events |
| Trinket Pockets | +1 trinket slot (§8.3) |
| 🪙 County Fair Blue Ribbon | Costs **250K coins**. Sell price ×2 **for this run** |
| Ring 1 capstone: **Potato PhD** | GS gain ×2; reveals Ring 2 |

### 6.5 Ring 2: Questionable Science (cost 150–10K ✨)
This is where it stops being reasonable.

| Node | Effect |
|---|---|
| Glow-Spuds | Unlocks the **Radioactive** variety: when harvested, it mutates neighbouring crops into random varieties |
| Potato Battery | Every 1,000 potatoes in storage gives farmhands +1% speed. A new seed-vs-sell tension: hoarding powers automation |
| Clone Vat | A building on the field: duplicates 1% of stored potatoes every 10 s |
| Sentient Spuds | Ready potatoes have a chance to **harvest and replant themselves** |
| Fry Pipeline | Auto-Sell turns potatoes into fries first: ×3 value, but goes through a visible processing queue |
| Tuber Tunnels | Unlocks an **underground layer**: a second field beneath the first (toggle view) |
| 🪙 Potato Lobbyist | Costs **1B coins**. The market price of potatoes is now set by you: ×5 sell price **for this run** |
| Ring 2 capstone: **The Eyes Have It** | Unlocks **Reincarnation** (Layer 2) |

### 6.6 Ring 3: Cosmic (Potato Eyes; outline only)
Lunar Farm (second field, low gravity: potatoes float off unless harvested quickly) · Satellite Irrigation (waters every field at once) · Gravitational Tuber (sales pull in bonus coins proportional to field mass) · Time-Spud (instantly collect the next 60 s of production; cooldown) · Spud Comet (random event: a comet of free potatoes) · Capstone **Event Horizon Hash Browns** → The Big Mash.

### 6.7 Ring 4: Metaphysical (Starch; outline only)
Church of the Holy Tuber (followers generate Faith, which boosts everything) · Become the Potato (role reversal: farmers now farm *you*, and the click target changes) · Multiverse Mashing (parallel farms with different rules: inverted gravity, potatoes that sell for negative coins, etc.) · Philosopher's Spud · Capstone **The Spudularity**: the universe is a potato. Infinite repeatable nodes follow.

---

## 7. Potato varieties (Ring 1+)
Inventory and seeds are tracked **per variety**. The architecture must support this from M1, even though only Yukon Gold exists until Ring 1.

| Variety | Grow time | Yield | Sell value | First seeds from |
|---|---|---|---|---|
| **Yukon Gold** (default) | ×1.0 | ×1.0 | ×1.0 | Start |
| **Fingerling** | ×0.5 | ×0.6 | ×1.0 | Market, 5 coins each |
| **Russet** | ×1.8 | ×2.2 | ×1.0 | Market, 8 coins each |
| **Purple Majesty** | ×1.2 | ×0.7 | ×3.0 | Market, 25 coins each |
| **Radioactive** (Ring 2) | ×0.8 | ×1.0 | ×2.0 | Glow-Spuds node |

The tool bar has a **seed selector** that chooses which variety the Plant action uses.

---

## 8. Roguelite systems (randomness per run)
All randomness uses a **seeded RNG per run**. The run seed is shown on the Retirement screen, which makes runs reproducible for debugging.

### 8.1 Field generation (M1 scope: Rocks + Fertile only)
Each new run generates terrain features on the field (they also appear when Field Size expands, on the new tiles):
- **Rocks** (~10% of tiles): block planting until cleared (3 clicks, or one Hoe swing).
- **Fertile patches** (~5%): +50% yield on that plot. Shown with darker soil and a small sparkle.
- *(later)* **Puddles**: always watered · **Golden Plot**: 1 per run, ×5 yield · **Old Stump**: blocks permanently, but can be dug out for a random trinket.

### 8.2 Almanacs (run modifiers; after the *Almanac Reader* node)
When retiring, the player **chooses 1 of 3 random Almanacs** for the next run (or "No Almanac"). Each is a trade-off and adds a **GS multiplier**, so riskier runs pay more. Examples:
- *Drought Year*: dry growth multiplier 0.05 (instead of 0.25); sprinklers ×2 radius. GS ×1.3
- *Rotten Luck*: Ready crops rot after 20 s; yield ×2. GS ×1.4
- *Bumper Crop*: yield ×3; sell price ×0.4. GS ×1.1
- *Rocky Road*: 35% rocks; Hoe upgrades are free. GS ×1.25
- *Tiny Plot*: Field max 6×6; yield ×4. GS ×1.5

### 8.3 Trinkets (run-only relics; M4)
Random items with run-long effects, offered by the **Traveling Merchant** event and found in stumps. Limited slots (base 3). Examples: *Lucky Horseshoe* (5% double harvests), *Grandpa's Pocket Watch* (+10% grow speed), *Suspicious Fertilizer* (yield ×1.5, 1% chance a harvest is a single giant potato worth 100×), *Scarecrow Hat* (crows never appear).

### 8.4 Random events (M4)
One event every ~2–4 min, announced with a small banner:
- **Traveling Merchant**: offers 3 trinkets for coins. Leaves after 60 s.
- **Market Boom / Slump**: sell price ×2 / ×0.5 for 45 s.
- **Rain Shower**: waters the whole field.
- **Crows**: 3–5 crows land on Ready plots. Click to shoo them before they steal the crop.
- **Golden Potato**: a golden potato appears on a random plot. Click it for a bonus of 60 s of production.

---

## 9. UI layout

```
┌─────────────────────────────────────────────────────────────────────┐
│ 🥔 1.2K (+35/s)    🪙 4.5K (+28/s)    ✨ 12        [Retire +3 ✨]    │  top bar
├───────────────────────────────────────────────┬─────────────────────┤
│                                               │ [Market][Upgrades]  │
│                                               │ [Skills][Stats][⚙]  │
│                  THE FIELD                    │                     │
│              (centred grid)                   │   panel content     │
│                                               │   (cards / buttons) │
│                                               │                     │
├───────────────────────────────────────────────┴─────────────────────┤
│  [Auto] [Plant] [Water] [Harvest]   Seed: [Yukon Gold ▾]            │  tool bar
└─────────────────────────────────────────────────────────────────────┘
```
- **Mobile/narrow screens:** the side panel becomes a bottom sheet with tabs; the field takes the top area.
- **Skills tab:** opens the Skill Tree **full screen** (pan and zoom) with a close button.
- **Stats tab:** this run and lifetime (potatoes harvested, coins earned, retirements, time played, best rates).
- **Settings:** number format, autosave interval, export/import save (text string), hard reset (double confirm), reduce motion.
- **Toasts** in a corner for unlocks, events and Grandma.
- **"Next goal" hint** under the top bar, e.g. "Next: Field Size II (25 🪙)", to help new players in the first minutes.

---

## 10. Art direction (basic, readable)
- **Style:** flat 2D, soft shapes, no outlines or a thin dark outline, warm earthy palette. Placeholder art drawn in code (simple shapes) is fine for M1. Swap in sprites later.
- **Tile:** 48 px logical size. The soil square has slight colour noise per tile so the field doesn't look sterile.
- **Crop stages:** seed mound → small sprout → leafy bush → flowering bush (Ready: bounce plus a potato peeking out).
- **Potato:** a lumpy brown ellipse with 2–3 darker dots (eyes). Varieties change the colour (gold, tan, purple, toxic green).
- **UI:** a rounded, friendly font (e.g. *Nunito* or *Fredoka*, bundled locally, not from a CDN, so the game works offline). High contrast. Cards with soft shadows.
- **Skill Tree:** each ring has its own background tint and node colour, getting stranger with each ring.
- Respect **reduce-motion** (OS setting and in-game toggle).

## 11. Sound
- **None at launch.** However, the core sim must emit **game events** on an event bus (`plant`, `water`, `harvest`, `sell`, `buy`, `unlock`, `retire`, `event_start`), so sound effects and music can be added later without touching game logic.

---

## 12. Technical direction (recommendation; the coder may push back)

### 12.1 Stack
| Concern | Choice | Why |
|---|---|---|
| Language | **TypeScript** (strict) | Type safety for a data-heavy game |
| Build | **Vite** | Fast dev server; static web build |
| Field rendering | **PixiJS v8** (WebGL/Canvas) | Fast 2D sprites for large fields (15×15+, multiple fields), particles, floating numbers |
| UI panels / HUD / Skill Tree | **DOM + Preact** (+ `@preact/signals`) | Incremental games are mostly UI: cards, tooltips and numbers are much easier in DOM. Preact is tiny |
| Big numbers | **break_infinity.js** (`Decimal`) behind a thin wrapper `Num` | Numbers will exceed 1e308. The wrapper lets us swap libraries |
| Tests | **Vitest** | Unit tests for the pure simulation core |
| Desktop | **Electron** (via electron-builder) | No extra toolchain, the same Chromium everywhere, a well-trodden path for web incrementals on Steam. *Tauri is an acceptable alternative if the coder prefers smaller binaries.* |
| Save | `localStorage` (web and Electron) + export/import string | Simple. A file-based save on desktop can come later |

### 12.2 Architecture rules
1. **Pure simulation core** (`src/core/`): no DOM or Pixi imports. All game state lives in one serialisable `GameState` object. The core has a `tick(state, dt)` function and action functions (`plant`, `water`, `harvest`, `sell`, `buyUpgrade`, `retire`…). It's **deterministic** given the state, including the RNG state, and is unit tested.
2. **Fixed timestep:** the simulation runs at **20 ticks/s**, decoupled from rendering (requestAnimationFrame). When the tab is hidden or the game was closed, run offline progress in a fast-forward loop with coarse steps (or analytically), capped.
3. **Data-driven content** (`src/data/`): `balance.ts` (all tunable constants from this GDD), `upgrades.ts`, `skillTree.ts`, `varieties.ts`, `almanacs.ts`, `events.ts`, `trinkets.ts`. Adding a node or upgrade should mean adding data, not code, wherever possible.
4. **Rendering** (`src/render/`) reads state and draws; **UI** (`src/ui/`) reads state and dispatches actions. Neither changes state directly.
5. **Event bus** for side effects (juice, toasts, future audio).
6. **Saves are versioned** (`saveVersion` + migration functions). See §12.5 for the resume requirement.

### 12.5 Leave and come back exactly where you left off (user requirement, v0.3)
The player must be able to close the game at any moment, on web or desktop, mid-run or mid-drag, and reopen it to **exactly the same state**.
- **Everything is saved:** the whole `GameState`, including every plot's progress and watered flag, rock HP, sprinkler positions, inventories (with fractional remainders), current upgrades, 🪙 nodes bought this run, the active tool and seed, Seed Reserve, RNG state, and stats. UI-only state (open panel, camera) is optional.
- **When it saves:** autosave **every 10 s**, plus immediately on: Retire, any purchase, `visibilitychange` → hidden, and `pagehide` (web). On desktop it also saves on Electron's window `close` / `before-quit`, and the window may only close **after** the save has completed.
- **On launch:** load the save automatically and drop the player straight back into the farm. No "Continue?" prompt. A new game starts only when there's no save.
- **Time while away:** without the *Night Shift* node, the farm is **frozen while closed**. Nothing grows and nothing is lost, so it resumes exactly as it was. With Night Shift, apply offline progress at its efficiency, then show a "While you were away…" summary.
- **Safety:** write saves atomically (keep the previous save as a backup slot; if the main save fails to parse, load the backup and show a toast). Export/import is a manual extra backup.
- **Test:** a unit test round-trips a mid-run state through save → load and asserts deep equality.

### 12.3 Stat system
Every gameplay number is a **stat** computed as `base` → apply all `add` effects → apply all `mul` effects, aggregated from: run upgrades, Skill Tree, variety, Almanac, trinkets, active events. Recompute when something changes (not every tick). Stats include (non-exhaustive):
`fieldSize, fieldSizeMax, plantBrush, waterBrush, harvestBrush, yieldPerHarvest, yieldMult, growTime, dryGrowthMultiplier, sellPriceMult, seedPotatoCost, sprinklerCount, sprinklerRadius, farmhandCount, farmhandInterval, autoSellRate, offlineEfficiency, offlineCapHours, gsGainMult, startingCoins, startingPotatoes, trinketSlots, rockChance, fertileChance`.

### 12.4 Developer tools (needed for balancing)
A debug panel (dev builds only, toggled with a hotkey): add coins/potatoes/GS, set game speed ×1/×10/×100, skip N minutes, unlock all nodes, reset, and show the RNG seed. A **headless balance script** that simulates an "optimal-ish" bot through the first run and prints the time to first Retire would be very valuable, but it's nice-to-have.

---

## 13. Milestones

| # | Milestone | Scope | Done when |
|---|---|---|---|
| **M0** | Scaffold | Vite + TS + Pixi + Preact + Vitest; Electron wrapper that loads the build; README with run/build commands for web and desktop | `npm run dev` shows a page; `npm run build` makes a static site; the desktop app opens it |
| **M1** | Core loop | Field (3×3 → 12×12), plot states, Auto + explicit tools, drag-paint, brushes, growth/watering, harvest juice, Market (sell, buy seeds, reserve), all §4.4 upgrades **except** Sprinklers/Farmhands, Rocks + Fertile terrain, number formatting, save/load/autosave with exact resume (§12.5), stat system, debug panel, Grandma | A new player can play 15 minutes of pure manual farming, and it feels good. Closing and reopening the game (web tab and desktop window) resumes the exact state |
| **M2** | Automation | Sprinklers (placement), Farmhands, rate displays, "next goal" hint, Stats tab | A full field runs mostly hands-off |
| **M3** | Prestige 1 | Retire flow, Golden Spuds, Skill Tree UI (radial, pan/zoom, fog of war), all of Ring 0, offline progress, Auto-Sell | Playtest: first Retire at ~15–25 min; the second run feels noticeably faster |
| **M4** | Roguelite layer | Ring 1, varieties, Almanacs, random events, trinkets, coin-priced nodes | Each run feels different |
| **M5** | Questionable | Ring 2, Tuber Tunnels (second field), Layer 2 design pass | — |
| **M6+** | Cosmic and beyond | Layers 2–3, Rings 3–4, the Spudularity, desktop packaging polish (icons, installers), optional Steam prep | — |

**Pacing targets (to check in playtests, not hard rules)**
- First upgrade affordable within **~30 s**.
- Field Size 5×5 within **~5 min**.
- First Retire available at **~15 min**, and worth taking at **~20–30 min**.
- Runs 2–5 should each be noticeably faster to the same point. Ring 0 mostly complete after **~2–3 h** total.

---

## 14. Open questions (for the user)
- **Q1 [RESOLVED v0.3]:** Coin-priced skill nodes last **only for the current run** (§6.1).
- **Q2 [RESOLVED v0.3]:** Keep *Spudlike* as the working title for now.
- **Q3:** Is mobile/touch a real target, or only "it runs in a browser"? *(Designed for touch anyway; it's cheap if done from the start.)*
- **Q4:** Should a long-term Steam release shape any decisions now? *(It doesn't change M0–M3.)*

---

## 15. Changelog
- **0.3 (2026-11-28):** User decisions: 🪙 coin-priced skill nodes last only for the current run, reset on Retire, and are always leaf nodes (§6.1, §5.1); Blue Ribbon cost lowered to 250K because it's bought again every run. New requirement §12.5: exact resume after closing (autosave every 10 s, plus on hide/close/purchase; desktop waits for the save before closing; backup slot; frozen time without Night Shift). *Spudlike* confirmed as the working title.
- **0.2 (2026-11-28):** Clarifications from the coder's M1 questions: fractional yields kept internally (§3.3); rocks are cleared by the Harvest action and the 3-hit/1-hit rule depends on Hoe level (§3.2a); field growth keeps existing plots (§3.2b); Sell 1/10 ignore the Seed Reserve (§4.3); hotkeys fixed (§3.4). Tech notes: electron-builder deferred to M6; `Num`/break_infinity is used only for currencies and costs, while timers and progress are plain numbers.
- **0.1 (2026-11-28):** First draft. Decisions from the user: voluntary prestige with no end state; Skill Tree persists while tools reset; tiles are clicked directly; 2D; basic art; no sound at first.
