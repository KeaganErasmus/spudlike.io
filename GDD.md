# SPUDLIKE — Game Design Document

> **Working title:** *Spudlike* (a potato roguelike). Easy to change later.
> **Version:** 1.8 · **Date:** 2026-11-28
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
4. **Readable at a glance.** Simple 2D art and clear numbers. The player can always see what every action and upgrade does and what it costs. **The game never recommends choices**: the player decides what to buy next (user decision, v0.7).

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
- Clearing rocks is part of the **Harvest action**. Farming (Auto, §3.4) hits every rock inside the Hoe brush; a rock is just another plot whose next action is "hit".
- **Hoe level 0:** each hit takes 1 of 3 HP; the rock is cleared on the 3rd hit. **Hoe level ≥ 1:** one hit clears it.
- A cleared rock becomes Soil.

### 3.2b Field growth
When Field Size increases, the grid grows outward and is re-centred on screen. **Existing plots keep their contents** (crops, sprinklers, terrain). Terrain (§8.1) is generated **only on the new tiles**.

### 3.4 Interaction (click tiles directly)
- **No farming tools (v1.6).** Clicking or dragging the field always farms with Auto. There are no Plant / Water / Harvest tools, buttons or hotkeys (`Q`/`1`/`2`/`3` are gone).
- **Tool bar** (bottom) holds **only placeables**: `Sprinkler ×N` (key **4**), `Channel ×N` (key **5**), `Scarecrow ×N` (key **6**), plus the seed selector once varieties exist (M4). Each button shows only once you own at least one of that item; with nothing to show, the bar is hidden. Selecting a button enters placement mode. Clicking it again, pressing its key again, or pressing **Esc** returns to farming. In dev builds, `` ` `` toggles the debug panel.
- **Auto (v0.9, hold-to-farm):** each plot gets **its own** next action from its state (§3.2): Harvest Ready > Water Dry > Plant Soil > hit Rock. Nothing is locked at pointer-down any more, so one sweep harvests, waters and replants.
  - Each action uses its own brush around the cursor. The Hoe brush covers harvesting and rocks, the Watering Can brush covers watering, and the Seed Bag brush covers planting.
  - A plot receives **at most one action per application**. Ripe plots get harvested in one application and replanted in the next one.
- **Brush:** each action has its own brush size from its upgrade (Seed Bag, Watering Can, Hoe; §4). The brush is a square centred on the cursor. Show a faint brush outline on hover (desktop). Show the largest of the three brushes.
- **Base behaviour (no Firm Grip):** click, or press and drag. Each plot under the brush path gets **one** application per press. Holding still does nothing more.
- **Hold to farm (v1.0: a Skill Tree unlock, the Firm Grip node in §6.3).** With Firm Grip, while the mouse button or finger is held down, the brush **repeats automatically** every `holdRepeatMs`. It's set by the node's level: **1000 / 500 / 250 ms** (1 / 2 / 4 applications/s). The repeat happens whether the cursor is still or moving. The details below apply once it's unlocked.
  - The first application happens instantly on pointer-down, so a single click still feels immediate.
  - Holding still over a growing crop harvests it the moment it ripens, then replants and waters it on the following applications.
  - **Moving while held** paints along the path, with line interpolation so fast moves don't skip plots. Plots crossed between repeats get one application as the cursor passes over them. A plot can't be acted on more than once per 250 ms window.
  - Works with mouse and touch. A two-finger gesture still pans/zooms and never farms.
  - "Out of seed potatoes!" shows at most once per hold, not on every repeat.
  - Juice still plays on each harvest, but floaters merge when several harvests land in the same ~250 ms (show "+27 🥔" once, not nine "+3"s), so the screen doesn't flood.
- Planting stops when potatoes run out. Show a gentle "Out of seed potatoes!" hint near the cursor.
- **Juice:** on harvest, a floating `+3 🥔` number and a small squash-and-stretch pop. On sell, a coin sparkle on the coin counter. Pops and squashes are short (≤ 300 ms). Floating numbers and hints may stay on screen up to ~700 ms so they're readable, and they scale with field zoom. Nothing may block input. Tiles render at most 96 px at default zoom.

### 3.5 Anti-softlock
If the player has **0 potatoes, no planted plots and fewer coins than one Seed Potato**, Grandma mails them **1 free potato** (small toast: "Grandma sent a potato. She believes in you."). Fully automatic.

### 3.6 First-time tutorial (v1.7, user request)
A short guided opening for a **brand-new save only**. It teaches plant → water → harvest → sell → buy, using one plot and one potato. It **ends in exactly the standard starting state (§4.2)**, so pacing and balance after it are unchanged.

**Setup.** Generate the normal 3×3 field (terrain included, same RNG), but force the **centre** plot to plain Soil. The other 8 tiles are shown as **overgrown** (long grass/weeds), which can't be clicked. Potatoes: **1**. Coins: **0**. The side panel, tool bar, rates and the Retire button are hidden. The top bar shows potatoes only, and coins once the player has some.

**Guide.** Grandma speaks in a small speech bubble beside the target. A gentle bouncing arrow and a highlight ring mark the **only** thing that accepts input in that step; everything else is dimmed. Reduce motion turns off the bounce and pulse. Clicks use Auto as normal (§3.4), one application per click.

| # | Step | Target | Grandma says (draft copy) | Advances when |
|---|---|---|---|---|
| 1 | Plant | centre plot | "Every potato farm starts with one potato. Click the soil to plant it." | plot is Planted (potatoes 1 → 0) |
| 2 | Water | centre plot | "Now give it a drink. Click it again." | plot is Watered |
| 3 | Grow | none (wait) | "Now we wait. Not long, potatoes are eager." | plot is Ready. **The tutorial crop grows in 4 s** (`tutorialGrowTime`) instead of 12 s |
| 4 | Harvest | centre plot | "Ready! Click to dig it up." | harvested: +3 potatoes (normal yield, normal floater and pop) |
| 5 | Sell | Market tab → `Sell 1` | "Three from one! Take one to market, keep the rest for planting." | the Market tab appears and opens with only `Sell 1` showing; sold: +1 🪙 |
| 6 | Upgrade | Upgrades tab → `Clear the Land` card | "A coin! Spend it on clearing some more land." | the Upgrades tab appears and opens with **one** card: **Clear the Land**, "Clears the weeds around your plot (1×1 → 3×3)", cost **1 🪙**; bought |
| 7 | Done | none | toast: "Grandma sent 3 potatoes. Go on, dear, you've got this." | automatic |

**Finish (step 7).** The weeds clear with a short rustle/poof, revealing the 8 tiles and their terrain. Grandma adds **+3 potatoes**, so the player has **5 potatoes, 0 coins, a 3×3 field, all upgrades at level 0**, exactly §4.2. All UI appears and the normal game begins. **Clear the Land** is a tutorial-only card. It never appears again and is **not** a Field Size level, so Field Size still starts at level 0 / 3×3. The 1 coin earned counts toward run stats as normal.

**Rules.**
- **Skip:** a small "Skip tutorial" link is shown in every step. Skipping jumps straight to the finish state: centre plot Soil, 5 potatoes, 0 coins, field revealed.
- **Saves:** the current step is saved (`tutorialStep`, `tutorialDone`) and resumes after reload. A save migration marks every **existing** save `tutorialDone = true`.
- **When it runs:** only on a new game, which includes after a hard reset (Skip is right there). It **never** runs after Retire or any other prestige.
- Grandma's anti-softlock (§3.5) doesn't apply during the tutorial.
- **This is the only guided UI in the game.** After it, there are still no "next goal" or suggested-upgrade hints; the player chooses.
- The balance bot always starts with `tutorialDone = true`.
- **Coder's calls (accepted):**
  - Steps advance the moment the action lands.
  - The finish *sets* potatoes to `startingPotatoes`, which is the same 5 and guarantees §4.2.
  - A corrupt save that falls back to a new farm also gets the (skippable) tutorial.
  - The rate display may briefly reflect the tutorial's harvest and sale.
  - Numbers are in `BALANCE.tutorial`. The card price is fixed and not scaled by `upgradeCostMultiplier`.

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
- A brand-new save first plays the tutorial (§3.6), which ends in exactly this state.

### 4.3 Market
- **Sell potatoes:** base **1 coin** per potato (×variety price ×multipliers). Buttons: `Sell 1`, `Sell 10`, `Sell All (above reserve)`.
- **Buy Seed Potato:** **2 coins** each (`Buy 1`, `Buy 10`). This is mainly a fallback, and later the way to get a new variety's first seeds.
- **Seed Reserve slider:** "Keep N potatoes for planting." `Sell All` and Auto-Sell never go below it. Default 10. The reserve is set **per variety**. `Sell 1` and `Sell 10` are deliberate manual choices, so they **ignore** the reserve.

### 4.4 Run upgrades (first-pass numbers)
Cost formula: `cost(level) = baseCost × growth^level` (level = current level, so the first purchase costs `baseCost`).

**Brush progression** (used by Seed Bag, Watering Can and Hoe): level 0 = 1×1 → 1 = 2×2 → 2 = 3×3 → 3 = 4×4 → 4 = 5×5 → 5 = 7×7 → 6 = whole field.

| Upgrade | Effect per level | Max level | Base cost | Growth | Cost of last level | Total to max |
|---|---|---|---|---|---|---|
| **Field Size** | +1 grid side (3×3 → 12×12) | 9 | 50 | ×2.2 | 27.4K | 50.3K |
| **Watering Can** | Water brush (progression above) | 6 | 10 | ×3.5 | 5.3K | 7.3K |
| **Seed Bag** ("seed distribution") | Plant brush | 6 | 15 | ×3.5 | 7.9K | 11.0K |
| **Hoe** | Harvest brush; also clears Rocks in one swing | 6 | 20 | ×3.5 | 10.5K | 14.7K |
| **Fertilizer** | +1 base yield per harvest (3 → 13) | 10 | 40 | ×1.8 | 7.9K | 17.8K |
| **Tilled Soil** | Grow time ×0.9 (multiplicative; ×0.35 at max), floor 1 s | 10 | 30 | ×1.8 | 6.0K | 13.4K |
| **Market Stall** | Sell price **×1.2** (multiplicative; ×6.2 at max) | 10 | 50 | ×1.8 | 9.9K | 22.3K |
| **Sprinklers** | +1 sprinkler to place (§4.5) | 8 | 200 | ×1.8 | 12.2K | 27.3K |
| **Farmhands** | +1 farmhand (§4.5) | 8 | 500 | ×1.6 | 13.4K | 35.0K |
| | | | | | **All upgrades maxed** | **≈ 199.0K** |

**Global cost multiplier (v1.8):** every base cost in this table is multiplied by `upgradeCostMultiplier = 0.8` (balance.ts), so the real total to max this table is ≈ 159K. The §4.7 upgrades also use this multiplier.

**Run ceiling (v1.2).** Buying everything in a run should cost roughly **150–200K coins**, so a perfect bot can max out at ~13–15 min of run 1. Income then levels off, and the best moment to retire follows soon after (target ~15–25 min for the bot, ~20–30 min for humans). Later runs reach the ceiling sooner, and the Skill Tree raises the ceiling through multipliers and extra levels (e.g. Bigger Barn adds 3 Field Size levels on the same curve: 53K / 117K / 258K). If later content needs more coin sinks, they come from the 🪙 nodes and new upgrades, not from making these curves steeper.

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

### 4.7 Advanced automation (v1.5, user request)
These are coin upgrades in the Upgrades panel. Like every run upgrade they **reset on Retire**, and they're shown as "???" teasers until unlocked. All prices below are base prices before `upgradeCostMultiplier`.

#### 4.7.1 Tractor
A single tractor that **drives a snake path over the whole field**. It goes along row 1 left → right, steps down, goes along row 2 right → left, and so on. From the last row it loops back to the first.
- **On every plot it enters**, it applies its attachments in order: **Harvest** a Ready crop → **Plant** Soil (only while potatoes > Seed Reserve, using the selected seed variety) → **Water** a Dry crop. A single pass can take an empty plot to planted and watered, and a ripe plot to harvested, replanted and watered.
- It drives over **rocks, sprinklers, scarecrows and channels** without acting on them. It never clears rocks.
- Its movement is continuous and smooth. It acts when its centre enters a plot. It faces its direction of travel, so the sprite flips on return rows.
- **When the field grows,** the path is rebuilt for the new size and the tractor continues from the nearest path point.
- It works alongside farmhands and players. It follows the core rule: one action per plot per sim tick.
- Tractor actions are **automation** (`source: 'auto'`), so no click sound.

| Upgrade | Unlock | Effect | Levels | Base cost | Growth |
|---|---|---|---|---|---|
| **Tractor** | Field Size ≥ 6×6 | Buys the tractor with a **Harvester** attachment. Speed 1.5 plots/s | 1 | 2,500 | — |
| **Seeder** attachment | Tractor owned | The tractor also plants | 1 | 4,000 | — |
| **Water Tank** attachment | Tractor owned | The tractor also waters | 1 | 3,500 | — |
| **Tractor Engine** | Tractor owned | Speed 1.5 → 2 → 2.5 → 3 → 4 plots/s | 4 | 2,000 | ×1.6 |

#### 4.7.2 Irrigation Channels
Water channels dug along the **grid lines between plots**, not on the plots themselves, so they don't take up farm space. Each channel runs the **full length of the field**, horizontally or vertically, and extends automatically when the field grows.
- **Every plot touching a channel** (the row or column on each side of the line) is **permanently watered**. Crops planted there start watered.
- **Placement:** use the toolbar's "Channel ×N" button (key **5**). Hovering highlights the nearest grid line; the mouse wheel or **R** switches between horizontal and vertical; click places it. Drag a channel to move it. Channels may cross each other. They can't be placed on the outer border of the field.

| Upgrade | Unlock | Effect | Levels | Base cost | Growth |
|---|---|---|---|---|---|
| **Irrigation Channels** | Field Size ≥ 5×5 and at least 1 Sprinkler bought | +1 channel to place | 4 | 2,500 | ×1.8 |

#### 4.7.3 Scarecrow Foreman
A placeable object that **occupies a plot**, like a sprinkler (move it by dragging; toolbar key **6**). Farmhands **act 50% faster** while their target plot is within radius 2 of a scarecrow (a 5×5 area), so their interval is divided by 1.5. Auras don't stack. Once random events exist (M4), scarecrows also keep **crows** off every plot in their area.

| Upgrade | Unlock | Effect | Levels | Base cost | Growth |
|---|---|---|---|---|---|
| **Scarecrow Foreman** | First Farmhand bought | +1 scarecrow to place | 3 | 1,500 | ×2.5 |

**Run ceiling impact:** these add ≈ 75K (base) to "everything maxed", so the bot pass needs re-tuning (§13 targets unchanged).

## 5. Prestige: Retiring (Layer 1)

### 5.1 Retire
- Voluntary. The player can **Retire** once they've earned **≥ `retireThreshold` coins in the current run** (base **50,000**, v1.4; was 25K in v0.8 and 10K in v0.1; lifetime coins earned this run, not current balance) **and** the retire would grant **≥ 1 ✨**.
- **Golden Spuds are based on all-time coins** (v0.8, replaces the per-run formula):
  - `L_before` = all coins ever earned in **previous** runs; `L_after` = `L_before + runCoinsEarned`.
  - `rawGain = ( sqrt(L_after / 1000) − sqrt(L_before / 1000) ) × gsGainMult + gsFraction`
  - `GS gained = floor(rawGain)`; `gsFraction = rawGain − floor(rawGain)` is saved and carries over, so nothing is lost to rounding.
  - The first run works out the same as before: 25K → 5 · 100K → 10 · 1M → 31.
  - **Why:** with a per-run formula, a tiny 30-second run straight after a big one gave the best ✨/minute, so "retire constantly" was optimal and tedious. With all-time coins, a run only pays well once it earns a meaningful amount **compared with everything you've earned before**. Each run naturally gets bigger and longer, and the best moment to retire is when your income stops growing quickly (around the time you've bought most upgrades). That's a real decision, not a reflex.
- The Retire button always shows a live preview: "**Retire now: +7 ✨ (next ✨ at 1.23M coins)**". The "next ✨" figure is the run-coin total at which the floor ticks up.
- **Run ceiling:** every run upgrade has a max level (v1.2: see the §4.4 table; maxing everything costs ≈ 190K). Income within a run therefore levels off, and that's when retiring becomes clearly worthwhile. The Skill Tree raises the ceiling for the next run.
- **Resets:** potatoes, coins, run upgrades, **🪙 coin-priced skill nodes**, field (regenerated with a new seed), sprinklers, farmhands, trinkets, Almanac.
- **Keeps:** Golden Spuds, Skill Tree, lifetime stats, settings, unlocked varieties (the knowledge stays; the seeds don't).
- **Flavour:** a short "Retirement party" screen with run stats (time, potatoes harvested, coins earned, best potatoes/sec), a confetti shower of potatoes, then the Skill Tree opens, then "Start new farm".

### 5.1a Retire flow, step by step (v0.5)
1. **Retire button** (top bar): always visible. Below the retire threshold it's disabled, and its tooltip shows the progress ("4.2K / 50.0K coins earned this run"). Above the threshold but with a gain of 0 ✨, the tooltip says "Earn X more coins this run for your first ✨". Once available it's highlighted and shows "Retire +N ✨". A gentle pulse plays the first time it becomes available.
2. **Confirm dialog:** "Retire and start a new farm?" It lists what you **gain** (+N ✨) and what **resets** (coins, potatoes, upgrades, field, coin-priced 🪙 nodes) vs what **you keep** (✨, Skill Tree). Buttons: `Retire` / `Keep farming`. Includes a "Don't ask again" checkbox, saved in settings.
3. **Retirement party screen:** run stats (run #, time, potatoes harvested, coins earned, best coins/sec, run seed) and a potato-confetti burst (skipped with reduce-motion). Button: `Spend Golden Spuds →`.
4. **Skill Tree, full screen,** in "between runs" mode. The header shows ✨ to spend, and a big `Start New Farm` button is always visible.
5. **New run:** generate a new run seed and a fresh field, then apply start-of-run effects:
   - Nest Egg: starting coins
   - Pocket Sprinkler: a free sprinkler, placed on a random plot near the centre
   - Muscle Memory: tool levels are set to `max(0, keptLevel)`
   - a starting potato bonus, if one exists
6. **Saving:** save immediately after the GS are granted (before the party screen) and again on Start New Farm. If the game is closed between those two points, reloading lands on the between-runs Skill Tree, not halfway through the old run.
7. **Stats:** `retirements` +1 and lifetime totals updated. The run counter "Farm #N" shows in the Stats tab.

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
- A node is buyable when **at least one connected inner node is owned** (path-based) and the player can afford it.
- **Visibility (v0.4).** The tree is browsable **from the very first minute**, before the first Retire:
  - **Revealed rings** (Ring 0 from the start; each later ring once the capstone before it is owned) show every node's name, flavor, effect and cost, even nodes the path rule doesn't let you buy yet. Players like to plan. Nodes off the path are drawn dimmed, with a lock icon.
  - **Unrevealed rings** appear as a dim band: the ring name shows as "???", and the nodes show as silhouettes with no text. Hovering one says "Own *<capstone name>* to reveal."
  - Rings beyond Ring 2 aren't drawn until the content exists.
- **Before the first Retire:** buying works (path + cost), but the player has 0 ✨. The Skills tab shows a banner: "Earn ✨ Golden Spuds by Retiring (unlocks at 10K coins earned this run)", with a progress bar towards 10K. The debug panel can add GS for testing.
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

### 6.3 Node data: Rings 0–2 (v0.4, authoritative)
Edges are listed **outward**, from the inner node to the outer one, and are undirected for the path rule. The coder chooses positions: lay each branch out in its own angular sector, put normal nodes inside their ring's band, and put capstones near the outer edge of the ring.

**Ring gates and branch sectors (v0.6).** Each ring's branches start from **different points of the ring inside it**, so the tree fills the whole circle and no edges cross. A ring's capstone acts as a **gate**, not as a graph bottleneck: **nodes in an unrevealed ring can't be bought, even when they're path-adjacent to an owned node**. Buying Farmer's Pride reveals, and so unlocks, all of Ring 1, and every Ring 1 entry point becomes buyable at once. Likewise for Potato PhD and Ring 2. Branch sectors (0° = up, clockwise):
| Branch | Ring 0 parent (angle) | Ring 1 nodes | Continues into Ring 2 |
|---|---|---|---|
| **Automation** | Pocket Sprinkler (~0°) | farmhand_union → sprinkler_mk2 → greenhouse, morning_dew, combine_harvester | greenhouse → potato_battery → clone_vat, fry_pipeline → 🪙 lobbyist; greenhouse → crop_duster |
| **Varieties** | Farmer's Pride (~135°) | seed_catalogue → deep_roots → 🪙 county_fair; crop_rotation → **potato_phd** | potato_phd → glow_spuds → spud_steroids, sentient_spuds → **eyes_have_it** |
| **Land** | Almanac Reader (~270°) | bigger_barn → compost_heap, trinket_pockets | compost_heap → mole_diplomacy → tuber_tunnels | Costs are `base × growth^level`. Effects listed in the table apply **per level**. Effects whose system doesn't exist yet are **inert**: the data and stat hooks exist, and the tooltip shows "*(coming in a later update)*".

#### Ring 0: Down to Earth (cost 1–10 ✨). Visible from the start.
| id | Name | Lv | Cost | Effect | → Connects outward to | Flavor |
|---|---|---|---|---|---|---|
| `first_spud` | The First Spud | 1 | free, owned | — | green_thumb, good_dirt, haggler, nest_egg, firm_grip | It all started with one potato. It always does. |
| `green_thumb` | Green Thumb | 5 | 1 ×2 | Yield ×1.25 | pocket_sprinkler | Your thumb is, medically speaking, quite green. |
| `good_dirt` | Good Dirt | 5 | 1 ×2 | Grow time ×0.9 | night_shift, muscle_memory | It's not just dirt. It's good dirt. |
| `haggler` | Haggler | 5 | 2 ×2 | Sell price ×1.2 | teenager_stand, bulk_discount | "Two coins? For THIS potato? Look at it." |
| `nest_egg` | Nest Egg | 3 | 2 ×3 | Start each run with 25 / 100 / 500 coins | almanac_reader | Grandma slipped some coins in your overalls. |
| `pocket_sprinkler` | Pocket Sprinkler | 1 | 2 | Start each run with 1 free sprinkler | farmhand_union | Fits in a pocket. Somehow. |
| `night_shift` | Night Shift | 3 | 3 ×2 | Offline progress 25 / 50 / 75%, cap 8 h | — | The potatoes grow while you sleep. Creepy, but profitable. |
| `muscle_memory` | Muscle Memory | 3 | 4 ×3 | Keep Watering Can / Seed Bag / Hoe at level 1 / 2 / 3 after retiring | farmers_pride | Your hands remember the hoe. |
| `teenager_stand` | Teenager at the Stand | 1 | 3 | Unlock Auto-Sell (10%/s above reserve) | farmers_pride | Paid in potatoes. Mostly on their phone. |
| `bulk_discount` | Bulk Discount | 1 | 2 | "Buy Max" button | — | Buy one, buy another one. |
| `firm_grip` | Firm Grip | 3 | 2 ×2 (2 / 4 / 8) | **Unlock hold-to-farm** (§3.4): the brush repeats while held, every 1000 / 500 / 250 ms (`holdRepeatMs` set by level: 1000 → 500 → 250) | — | You've stopped letting go of the hoe. Doctors are concerned. |
| `almanac_reader` | Almanac Reader | 1 | 8 | Unlock Almanacs | bigger_barn | The almanac says it will be a year. |
| `farmers_pride` | **Farmer's Pride** (capstone) | 1 | 10 | GS gain ×1.5 · **reveals Ring 1** | seed_catalogue | You stand a little taller. Your potatoes notice. |

#### Ring 1: Agricultural Science (cost 12–150 ✨). Three branches: Varieties, Automation, Land.
| id | Name | Lv | Cost | Effect | → Connects outward to | Flavor |
|---|---|---|---|---|---|---|
| `seed_catalogue` | Seed Catalogue | 1 | 12 | Unlock Varieties (§7) and the seed selector | crop_rotation, deep_roots | Forty pages of potatoes. You've read it eleven times. |
| `deep_roots` | Deep Roots | 5 | 15 ×1.8 | Yield ×1.4 | county_fair | The roots go down. Way down. Something down there says hi. |
| `county_fair` | 🪙 County Fair Blue Ribbon | 1 | **250K coins** (run-only leaf) | Sell price ×2 this run | — | First prize in the Potato Division. You were the only entrant. |
| `crop_rotation` | Crop Rotation | 1 | 30 | A plot planted with a different variety than its last crop gets +50% yield (`cropRotationBonus` +0.5) | potato_phd | The soil gets bored too. |
| `farmhand_union` | Union of Farmhands | 1 | 15 | Farmhand interval ×0.5 | sprinkler_mk2, morning_dew, combine_harvester | Better pay, better hours, faster hoeing. |
| `morning_dew` | Morning Dew | 3 | 15 ×2 | Dry growth multiplier +0.15 (0.25 → 0.70) | — | Free water, delivered daily by the sky. |
| `sprinkler_mk2` | Sprinkler Mk II | 1 | 35 | Sprinkler radius +1 (5×5) | greenhouse | Now with 178% more spray. |
| `greenhouse` | Greenhouse | 1 | 60 | Immune to negative weather events | potato_battery, crop_duster | Weather is something that happens to other farmers. |
| `combine_harvester` | Combine Harvester | 1 | 45 | The tractor works **3 rows at once** (its row plus the rows above and below), and its snake path steps 3 rows at a time. Inert until the player owns a Tractor in the run | — | Like a tractor, but it went to college. |
| `bigger_barn` | Bigger Barn | 1 | 20 | Field Size max +3 (to 15×15). The Field Size upgrade gains 3 more levels on the same cost curve | compost_heap, trinket_pockets | You bought the neighbour's field. The neighbour is unclear on how. |
| `compost_heap` | Compost Heap | 3 | 20 ×2 | 10% chance that a harvested plot replants itself for free, same variety, watered state kept (`compostChance` +0.1) | mole_diplomacy | Yesterday's peels, tomorrow's potatoes. |
| `trinket_pockets` | Trinket Pockets | 2 | 40 ×2 | Trinket slots +1 | — | Overalls with more pockets than seems legal. |
| `potato_phd` | **Potato PhD** (capstone) | 1 | 150 | GS gain ×2 · **reveals Ring 2** | glow_spuds | Your thesis: "Potatoes: A Lot of Them." |

#### Ring 2: Questionable Science (cost 200–10K ✨)
| id | Name | Lv | Cost | Effect | → Connects outward to | Flavor |
|---|---|---|---|---|---|---|
| `glow_spuds` | Glow-Spuds | 1 | 200 | Unlock the Radioactive variety (mutates neighbouring crops on harvest) | spud_steroids, sentient_spuds | Perfectly safe. Please stop asking why they hum. |
| `spud_steroids` | Very Enthusiastic Fertilizer | 5 | 200 ×2.2 | Yield ×2 | — | It's not steroids. It's enthusiasm. |
| `sentient_spuds` | Sentient Spuds | 3 | 350 ×2 | Each Ready plot has a 5% chance each second to harvest itself into inventory and replant the same variety for free (`sentientChance` +0.05) | eyes_have_it | They've learned to plant themselves. They have not learned to stop. |
| `potato_battery` | Potato Battery | 1 | 250 | Farmhands +1% speed per 1,000 stored potatoes (all varieties), capped at +200% | clone_vat, fry_pipeline | A potato powers a clock. A million potatoes power a farmhand. |
| `crop_duster` | Crop-Duster Plane | 3 | 400 ×2.5 | Every **30 / 20 / 10 s** a plane flies over the next column (cycling left → right): it **waters** every crop in that column and adds **+25% growth progress** to every growing crop there. Automation, no click sound | — | The pilot is a potato. Nobody asked how. |
| `clone_vat` | Clone Vat | 3 | 400 ×2.5 | Every 10 s, adds 1% of stored potatoes, per variety (`cloneRate` +0.01) | — | Every potato is unique. Except these ones. |
| `fry_pipeline` | Fry Pipeline | 1 | 800 | Auto-Sell sends potatoes through a fryer queue first: ×3 value. Queue throughput gets detailed in M5 | potato_lobbyist | Why sell a potato when you can sell a fry? |
| `potato_lobbyist` | 🪙 Potato Lobbyist | 1 | **1B coins** (run-only leaf) | Sell price ×5 this run | — | Big Potato has entered the chat. It's you. You are Big Potato. |
| `mole_diplomacy` | Mole Diplomacy | 1 | 600 | No new rocks generate (`rockChance` ×0) | tuber_tunnels | The moles agree to move the rocks in exchange for "tunnel rights". |
| `tuber_tunnels` | Tuber Tunnels | 1 | 1,500 | Unlock the underground second field (toggle view) | — | The moles left a whole second farm down there. |
| `eyes_have_it` | **The Eyes Have It** (capstone) | 1 | 10,000 | Unlock Reincarnation (Layer 2) · **reveals Ring 3** | — *(Ring 3 in a later version)* | Every potato has eyes. Lately they've been watching you. |

**New ids:** features `cropRotation`, `weatherImmunity`, `radioactive`, `potatoBattery`, `fryPipeline`, `tuberTunnels`, `reincarnation` (`varieties` already exists); stats `cropRotationBonus`, `compostChance`, `sentientChance`, `cloneRate`. Constants for `balance.ts`: `batteryPer1000 = 0.01`, `batteryCap = 2.0`, `cloneIntervalSec = 10`, `fryValueMult = 3`.

**Active now vs inert:**
- Working as soon as they're bought: Green Thumb, Good Dirt, Haggler, Deep Roots, Morning Dew, Very Enthusiastic Fertilizer, Mole Diplomacy, Bigger Barn, Bulk Discount.
- Inert until their system ships:
  - Retire (M3): the GS multipliers' payoff, Nest Egg, Muscle Memory
  - M2: Pocket Sprinkler, Union of Farmhands, Sprinkler Mk II, Auto-Sell
  - M3: Night Shift
  - M4: Varieties, Crop Rotation, Almanacs, Trinkets, Greenhouse
  - M5: the remaining Ring 2 systems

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
│  [Sprinkler ×2] [Channel ×1] [Scarecrow ×1]   Seed: [Yukon Gold ▾]  │  tool bar
└─────────────────────────────────────────────────────────────────────┘
```
- **Mobile/narrow screens:** the side panel becomes a bottom sheet with tabs; the field takes the top area.
- **Skills tab:** opens the Skill Tree **full screen** (pan and zoom) with a close button.
- **Stats tab:** this run and lifetime (potatoes harvested, coins earned, retirements, time played, best rates).
- **Settings:** number format, autosave interval, export/import save (text string), hard reset (double confirm), reduce motion, sound effects volume and mute (§11).
- **Toasts** in a corner for unlocks, events and Grandma.
- **No "next goal" / recommended-upgrade hints** (removed in v0.7 by user decision). Don't add UI that suggests what to buy.

---

## 10. Art direction (basic, readable)
- **Style:** flat 2D, soft shapes, no outlines or a thin dark outline, warm earthy palette. Placeholder art drawn in code (simple shapes) is fine for M1. Swap in sprites later.
- **Tile:** 48 px logical size. The soil square has slight colour noise per tile so the field doesn't look sterile.
- **Crop stages:** seed mound → small sprout → leafy bush → flowering bush (Ready: bounce plus a potato peeking out).
- **Potato:** a lumpy brown ellipse with 2–3 darker dots (eyes). Varieties change the colour (gold, tan, purple, toxic green).
- **UI:** a rounded, friendly font (e.g. *Nunito* or *Fredoka*, bundled locally, not from a CDN, so the game works offline). High contrast. Cards with soft shadows.
- **Skill Tree:** each ring has its own background tint and node colour, getting stranger with each ring.
- Respect **reduce-motion** (OS setting and in-game toggle).

### 10.1 Sprite sheet: user-drawn art (v1.3)
The art is currently drawn in code. The user is drawing replacement sprites. The game loads any PNG it finds in `Assets/sprites/` by file name and **falls back to the code-drawn version** for any file that's missing, so sprites can be replaced one at a time.

**Size rules**
- One field tile is **48 game units** and shows at **up to 96 screen pixels**. So draw tile-sized sprites at **96×96 px** (2× resolution, crisp at max zoom).
- **Pixel-art option:** draw at **48×48** (or 24×24) and set `art.pixelArt = true`. The game then scales with nearest-neighbour (no blur). Whichever size you use, all tile sprites must be the same size.
- PNG with transparency. Every overlay sprite is drawn **centred on the tile**, so leave empty space where the soil should show through.

| File (`Assets/sprites/…`) | Size (2× / pixel) | Layer | Notes |
|---|---|---|---|
| `soil.png` | 96 / 48 | ground (opaque) | Empty tilled plot. Fills the whole tile; the game leaves a ~1.5 px gap between tiles, so draw edge to edge |
| `soil_dry.png` | 96 / 48 | ground | Planted but not watered (paler) |
| `soil_wet.png` | 96 / 48 | ground | Watered (darker, wet) |
| `fertile.png` | 96 / 48 | overlay on ground | Sparkle/marking for Fertile plots (the game also darkens the soil slightly) |
| `crop_0_seed.png` | 96 / 48 | overlay | Seed mound, just planted |
| `crop_1_sprout.png` | 96 / 48 | overlay | Small sprout |
| `crop_2_leafy.png` | 96 / 48 | overlay | Leafy bush |
| `crop_3_ready.png` | 96 / 48 | overlay | Flowering bush, ready to harvest (the game adds a bounce) |
| `potato_peek.png` | 96 / 48 | overlay, under the bush | Potato peeking out of a ready crop. Draw it in **light grey/white**: the game tints it per variety (gold, tan, purple…) |
| `rock.png` | 96 / 48 | overlay | Rock |
| `rock_hit1.png`, `rock_hit2.png` | 96 / 48 | overlay | The rock after 1 and 2 hits (cracks). Optional: if missing, `rock.png` is reused |
| `sprinkler.png` | 96 / 48 | overlay | Sprinkler head on a post |
| `tractor.png` | 96 / 48 | vehicle | Tractor **facing right** (the game flips it on return rows). A combine harvester uses `combine.png` if present (96×96, the game stretches it to 3 rows tall); otherwise `tractor.png` |
| `scarecrow.png` | 96 / 48 | overlay | Scarecrow Foreman |
| `channel.png` | 96×16 / 48×8 | overlay | One horizontal segment of an irrigation channel, tiled along the line and rotated for vertical lines. Optional: code-drawn water by default |
| `crop_duster.png` | 96 / 48 | vehicle | Plane **facing up** (it flies along columns) |
| `farmhand.png` | 48 / 24 | character | Little farmer, about half a tile. The game makes it hop |
| `icon_potato.png`, `icon_coin.png`, `icon_golden_spud.png` | 64 / 32 | UI | Replace the 🥔 🪙 ✨ emoji in the top bar, cards and floaters |

Later (as features ship): per-variety potato icons, skill tree node icons, weather/event art.

## 11. Sound
- The core sim emits **game events** on an event bus (`plant`, `water`, `harvest`, `sell`, `buy`, `unlock`, `retire`, `event_start`). Audio only listens to these events and never touches game logic.
- **Farm action click (v1.1, user-supplied asset `Assets/click.mp3`).** Plays whenever the **player** performs an action on the farm: plant, water, harvest, rock hit or clear, and placing or moving a sprinkler.
  - **Once per application, not once per plot.** A brush that harvests 25 plots plays **one** click. Each hold-to-farm repeat that does something plays one click. An application that changes nothing (e.g. holding over growing crops) is **silent**.
  - **Throttle:** at most one click every ~60 ms. Add a slight random pitch variation of ±5% so repeats don't sound robotic.
  - **Not** for farmhands, sprinklers watering, auto-sell or offline/catch-up simulation. Only direct player actions click, otherwise automation would turn into constant noise.
  - **Playback:** use the Web Audio API with the clip decoded once into a buffer, for low latency and overlapping playback. It works the same on web and Electron. Browsers block audio until the first user gesture; the first farm click counts as that gesture, so it should play from the very first action.
  - The asset is loaded through the build (e.g. imported so Vite bundles it), so the web build, the desktop build and offline play all work. Keep the source file at `Assets/click.mp3` as supplied, or copy it into the project's asset folder; that's the coder's call.
- **Settings:** a **Sound effects** volume slider (0–100%, default 70%) plus a mute toggle, saved in settings. The hotkey `M` toggles mute.
- More sounds (sell, buy, retire, music) can follow the same pattern later.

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
- **Everything is saved:** the whole `GameState`, including every plot's progress and watered flag, rock HP, sprinkler positions, inventories (with fractional remainders), current upgrades, 🪙 nodes bought this run, the selected seed, Seed Reserve, RNG state, and stats. UI-only state (open panel, camera) is optional.
- **When it saves:** autosave **every 10 s**, plus immediately on: Retire, any purchase, `visibilitychange` → hidden, and `pagehide` (web). On desktop it also saves on Electron's window `close` / `before-quit`, and the window may only close **after** the save has completed.
- **On launch:** load the save automatically and drop the player straight back into the farm. No "Continue?" prompt. A new game starts only when there's no save.
- **Open but hidden** (background tab, minimised window): the game is still **running** and time passes at full speed. When the page becomes visible again, the sim catches up on the **full real elapsed time** with a chunked fast-forward, even if the browser throttled timers. Don't cap catch-up at 5 s. Very long gaps can use the same fast-forward path as offline progress, at 100% efficiency. The hidden-tab autosave still runs.
- **Time while closed:** without the *Night Shift* node, the farm is **frozen while closed**. Nothing grows and nothing is lost, so it resumes exactly as it was. With Night Shift, apply offline progress at its efficiency, then show a "While you were away…" summary.
- **Safety:** write saves atomically (keep the previous save as a backup slot; if the main save fails to parse, load the backup and show a toast). Export/import is a manual extra backup.
- **Test:** a unit test round-trips a mid-run state through save → load and asserts deep equality.

### 12.3 Stat system
Every gameplay number is a **stat** computed as `base` → apply all `add` effects → apply all `mul` effects, aggregated from: run upgrades, Skill Tree, variety, Almanac, trinkets, active events. Recompute when something changes (not every tick). Stats include (non-exhaustive):
`fieldSize, fieldSizeMax, plantBrush, waterBrush, harvestBrush, yieldPerHarvest, yieldMult, growTime, dryGrowthMultiplier, sellPriceMult, seedPotatoCost, sprinklerCount, sprinklerRadius, farmhandCount, farmhandInterval, autoSellRate, offlineEfficiency, offlineCapHours, gsGainMult, startingCoins, startingPotatoes, trinketSlots, rockChance, fertileChance`.

### 12.4 Developer tools (needed for balancing)
A debug panel (dev builds only, toggled with a hotkey): add coins/potatoes/GS, set game speed ×1/×10/×100, skip N minutes, unlock all nodes, reset, and show the RNG seed. **Headless balance bot** (`npm run balance`, M2) drives the pure core with no rendering:
- **Player model:** a human-ish player using the Auto tool. **Without Firm Grip: 3 applications per second** (clicking/dragging). **With Firm Grip: 1 / 2 / 4 applications per second** by level, or 3/s if that's higher, since a player can always out-click a slow hold. Each application is centred where it covers the most work. Between runs, the bot should consider Firm Grip like any other active node. It moves the cursor to a new spot at most once per second, because humans don't teleport. It sells everything above the Seed Reserve, buys the **cheapest affordable upgrade** with a simple value heuristic (the coder may refine it), and places sprinklers greedily to cover the most plots.
- **Inputs:** a configurable number of runs; in each run it retires at the moment its GS/minute is highest. Skill Tree buying between runs is greedy: the cheapest active node first.
- **Output:** a table across **10 seeds** (median, min, max) with the time to: first upgrade, Field 5×5, first Sprinkler, first Farmhand, 10K run coins (Retire available), and the moment it actually retires (with GS earned). Also the same for runs 2–3.
- Output goes to the console and to `balance-report.md`, so the designer can read it.

---

## 13. Milestones

| # | Milestone | Scope | Done when |
|---|---|---|---|
| **M0** | Scaffold | Vite + TS + Pixi + Preact + Vitest; Electron wrapper that loads the build; README with run/build commands for web and desktop | `npm run dev` shows a page; `npm run build` makes a static site; the desktop app opens it |
| **M1** | Core loop | Field (3×3 → 12×12), plot states, Auto + explicit tools, drag-paint, brushes, growth/watering, harvest juice, Market (sell, buy seeds, reserve), all §4.4 upgrades **except** Sprinklers/Farmhands, Rocks + Fertile terrain, number formatting, save/load/autosave with exact resume (§12.5), stat system, debug panel, Grandma | A new player can play 15 minutes of pure manual farming, and it feels good. Closing and reopening the game (web tab and desktop window) resumes the exact state |
| **M2** | Automation **+ Retire** (v0.5: user moved Retire forward) | **First:** the Retire flow (§5.1, §5.1a) with Golden Spud gain and the Retire-dependent Ring 0 effects (Nest Egg, Muscle Memory, Pocket Sprinkler). **Then:** Sprinklers (placement), Farmhands, Auto-Sell, rate displays, Stats tab. **Then:** the headless balance bot (§12.4) | The player can Retire, spend ✨, and start a faster new run. A full field runs mostly hands-off. The bot reports the §13 pacing numbers |
| **M3** | Prestige 1 polish | Offline progress (Night Shift + "While you were away" summary), Skill Tree polish, first balance pass using the bot's data | Playtest: first Retire at ~15–25 min; the second run feels noticeably faster |
| **M4** | Roguelite layer | Ring 1, varieties, Almanacs, random events, trinkets, coin-priced nodes | Each run feels different |
| **M5** | Questionable | Ring 2, Tuber Tunnels (second field), Layer 2 design pass | — |
| **M6+** | Cosmic and beyond | Layers 2–3, Rings 3–4, the Spudularity, desktop packaging polish (icons, installers), optional Steam prep | — |

**Pacing targets (to check in playtests, not hard rules)**
- First upgrade affordable within **~30 s**.
- Field Size 5×5 within **~5 min**.
- First Retire available at **~15 min**, and worth taking at **~20–30 min**.
- **Bot-equivalent targets** (v0.8): the bot plays perfectly, so its times should be about **0.7×** the human targets: Field 5×5 ~3.5 min, Retire available ~10 min, Scenario A (peak ✨/min) retire in run 1 at **~15–25 min**. **No micro-runs:** a Scenario A run should never retire before ~5 min, and every run should earn more ✨ than the one before it.
- Runs 2–5 should each be noticeably faster to the same point. Ring 0 mostly complete after **~2–3 h** total.

---

## 14. Open questions (for the user)
- **Q1 [RESOLVED v0.3]:** Coin-priced skill nodes last **only for the current run** (§6.1).
- **Q2 [RESOLVED v0.3]:** Keep *Spudlike* as the working title for now.
- **Q3:** Is mobile/touch a real target, or only "it runs in a browser"? *(Designed for touch anyway; it's cheap if done from the start.)*
- **Q4:** Should a long-term Steam release shape any decisions now? *(It doesn't change M0–M3.)*

---

## 15. Changelog
- **1.8 (2026-11-28):** The coder's Automation II re-tune is written back. The bot now places channels (the line that newly waters the most) and scarecrows (the densest recent farmhand targets). Levers: `upgradeCostMultiplier` 0.9 → **0.8**, Field Size base 45 → **50**, retire threshold stays **50K**. Bot medians, 10 seeds, Scenario A: first upgrade ~33s ✅; 5×5 3m27s ✅; Retire available 8m05s (accepted as in v1.4, ≈ 11.5 min for a human); run-1 retire 24m36s ✅; ✨ 45 → 51 → 89, rising in 10/10 ✅; no micro-runs or caps ✅. Scenario B ✨: 45 / 69 / 104. The old 180-min cap was a stale report. §4.4's Field Size row is recomputed for base 50 (the old row had values for base 40).
- **1.7 (2026-11-28):** User request: a first-time tutorial (§3.6). It starts with 1 centre plot (the rest of the 3×3 is overgrown) and 1 potato. Grandma guides plant → water → harvest (4 s tutorial grow) → Sell 1 → buy the one-off **Clear the Land** card (1 🪙), then sends +3 potatoes, which gives exactly the §4.2 start. Skippable, resumes from saves, new games only (existing saves are marked done), never after prestige. It is the only guided UI.
- **1.6 (2026-11-28):** User request: the bottom tool bar no longer has farming actions. Plant / Water / Harvest tools and the `Q`/`1`/`2`/`3` hotkeys are removed; clicking the field always farms with Auto (§3.4, §3.2a). The bar holds only placeables (Sprinkler, Channel, Scarecrow; keys 4/5/6, Esc to cancel), each shown once owned, plus the M4 seed selector. The active tool is no longer saved (§12.5).
- **1.5 (2026-11-28):** User request for more automation. Added §4.7: **Tractor** (coin upgrade per run, user choice; snake path, Harvester/Seeder/Water Tank attachments, Engine speed), **Irrigation Channels** (placed on grid lines; permanently water adjacent plots) and **Scarecrow Foreman** (+50% farmhand speed in a 5×5 area; keeps crows away later). New skill nodes: **Combine Harvester** (Ring 1, 3-row tractor) and **Crop-Duster Plane** (Ring 2, waters and boosts one column on a timer). New sprites: tractor, combine, scarecrow, channel, crop_duster.
- **1.4 (2026-11-28):** The coder's v1.2 tuning results are written back (3 iterations within the approved levers): `upgradeCostMultiplier` 0.9, retire threshold 50K, Field Size base 45. Bot results: 5×5 3m45s ✅; Retire available 8m27s (accepted, since humans are likely ~10–12 min); Scenario A run-1 retire 24m10s ✅; no micro-runs ✅; ✨ rising every run ✅ (44 → 52 → 87).
- **1.3 (2026-11-28):** Added §10.1, the sprite list and sizes for user-drawn art (96×96 tiles, or 48×48 pixel art), with fallback to code-drawn art per missing file.
- **1.2 (2026-11-28):** Second balance pass. Run 1 never peaked because maxing every upgrade cost ~7e8 coins. All upgrade curves are flattened and capped so maxing everything costs ≈ 190K (§4.4 table, with totals). Market Stall: 10 levels at ×1.2. Fertilizer and Tilled Soil: 10 levels. Sprinklers and Farmhands: 8 levels. Field Size: base 40, growth ×2.2. Brushes: growth ×3.5.
- **1.1 (2026-11-28):** User-supplied sound `Assets/click.mp3` plays on every player farm action: once per application, silent when nothing changes, throttled with pitch variation, never for automation (§11). Added volume/mute settings.
- **1.0 (2026-11-28):** User decision: hold-to-farm is no longer free. It's unlocked by a new Ring 0 node, **Firm Grip** (3 levels, 2/4/8 ✨, repeat every 1000/500/250 ms), connected directly from The First Spud so it can be bought after the first Retire. Without it, farming is click/drag with one application per plot per press. Auto's per-plot action choice stays in the base game. The bot model was updated to match.
- **0.9 (2026-11-28):** User request: **hold to farm** (§3.4). Holding the pointer repeats the brush every 250 ms, still or moving. Auto now picks each plot's own action, so the old "locked at pointer-down" rule is gone. Harvest floaters merge. The bot's player model should switch to 4 Auto applications/s.
- **0.8 (2026-11-28):** First balance pass, from the bot report (run 1 in Scenario A never peaked in 180 min; run 2 degenerated into 30-second micro-runs). Changes: ✨ are now based on all-time coins (delta formula with a carried fraction, §5.1); retire threshold 10K → 25K and requires ≥ 1 ✨; Market Stall capped at 20 levels with ×2.3 cost growth; added bot-equivalent pacing targets (§13).
- **0.7 (2026-11-28):** User decision: removed the "next goal" / recommended-upgrade hint (§9, pillar 4, M2). The player makes their own choices.
- **0.6 (2026-11-28):** Skill Tree graph restructured to fix the lopsided wedge (§6.3, 'Ring gates and branch sectors'). Ring 1 branches now start from Pocket Sprinkler / Farmer's Pride / Almanac Reader, and Ring 2 branches continue from their Ring 1 parents. New rule: nodes in an unrevealed ring can't be bought; capstones act as gates. Edge changes: pocket_sprinkler→farmhand_union, almanac_reader→bigger_barn, farmers_pride→seed_catalogue only, greenhouse→potato_battery, compost_heap→mole_diplomacy, potato_phd→glow_spuds only. Removed: greenhouse/compost→potato_phd and clone_vat/tuber_tunnels→eyes_have_it.
- **0.5 (2026-11-28):** The user asked for Retire now. It moves from M3 into M2 and gets built first. Added §5.1a (step-by-step Retire flow). M2 now also includes Auto-Sell and the balance bot. Specced the bot in §12.4. M3 is now offline progress, polish and the first balance pass.
- **0.4 (2026-11-28):** Skill Tree detailed for Rings 0–2 (§6.3): ids, edges, levels, costs, effects, flavor, 🪙 leaves, and which nodes are active now vs inert. The old §6.3–6.5 summary tables were replaced. New visibility rules: the tree is browsable before the first Retire, and revealed rings show full info (§6.1). Rulings on the coder's handoff calls: floaters ≤ ~700 ms and scale with zoom, 96 px tile cap (§3.4); Seed Reserve per variety; a hidden-but-open game keeps running with full catch-up (§12.5). Added two Ring 1 nodes (Deep Roots, Morning Dew) and two Ring 2 nodes (Very Enthusiastic Fertilizer, Mole Diplomacy).
- **0.3 (2026-11-28):** User decisions: 🪙 coin-priced skill nodes last only for the current run, reset on Retire, and are always leaf nodes (§6.1, §5.1); Blue Ribbon cost lowered to 250K because it's bought again every run. New requirement §12.5: exact resume after closing (autosave every 10 s, plus on hide/close/purchase; desktop waits for the save before closing; backup slot; frozen time without Night Shift). *Spudlike* confirmed as the working title.
- **0.2 (2026-11-28):** Clarifications from the coder's M1 questions: fractional yields kept internally (§3.3); rocks are cleared by the Harvest action and the 3-hit/1-hit rule depends on Hoe level (§3.2a); field growth keeps existing plots (§3.2b); Sell 1/10 ignore the Seed Reserve (§4.3); hotkeys fixed (§3.4). Tech notes: electron-builder deferred to M6; `Num`/break_infinity is used only for currencies and costs, while timers and progress are plain numbers.
- **0.1 (2026-11-28):** First draft. Decisions from the user: voluntary prestige with no end state; Skill Tree persists while tools reset; tiles are clicked directly; 2D; basic art; no sound at first.
