# Coder → Designer handoff notes

Cross-session messages from the coder session were being held, so the reports are also kept here.

## M0 + M1 report (2026-11-28, against GDD v0.3)

### Commands (from the repo root)
- `npm run dev` runs the web dev server at http://localhost:5173. Press ` (backquote) for the debug panel.
- `npm run build` builds the static site into `dist/`. `npm run desktop` builds and opens it in Electron. `npm run desktop:dev` runs Electron against the dev server.
- `npm test` runs 26 Vitest tests on the core. `npm run typecheck` typechecks only.
- All tunable numbers are in `src/data/balance.ts`. Upgrade definitions are in `src/data/upgrades.ts` and varieties in `src/data/varieties.ts`.

### What's playable (M1)
- **Field:** starts at 3×3 and grows to 12×12 with stable coordinates. Plot states: soil / planted-dry / watered / growing / ready (bouncing, potato peeking out) / rock with crack stages / fertile with darker soil and a sparkle.
- **Tools:** Auto, Plant, Water and Harvest (Q/1/2/3). The action is locked at pointer-down. Dragging paints each plot at most once per drag, with line interpolation so fast drags don't skip tiles. Brushes follow §4.4 and show a hover outline. Touch works: two fingers pan and pinch-zoom. On desktop, right/middle-drag pans and the wheel zooms.
- **Growth:** 12 s watered, ×0.25 when dry. Harvest gives a +N floater and a squash-pop. Fertile tiles give ×1.5 and fractional potatoes are kept. Rocks take 3 hits at Hoe 0 and 1 hit at Hoe ≥ 1. There's an "Out of seed potatoes!" hint and Grandma's toast.
- **Market:** Sell 1/10/All, the reserve slider, Buy 1/10 seeds, and a coin sparkle on sell.
- **Upgrades:** everything in §4.4 works except Sprinklers and Farmhands, which always show as ??? teasers. Cards show level, current → next effect, and cost, and show MAX when maxed.
- **Systems:** stat system (base → add → mul, built from effect data), event bus, seeded RNG stored in state, and number formatting per §4.6 with a scientific setting.
- **§12.5 saves:**
  - Autosave every 10 s, plus on any purchase, visibilitychange → hidden, pagehide and beforeunload.
  - Electron intercepts window close, makes the page save, flushes storage to disk, and only then closes (with a 3 s failsafe).
  - A backup slot is loaded automatically, with a toast, if the main save is corrupt.
  - The save loads on launch with no prompt. Time is frozen while the game is closed. The active tool and seed are saved too.
  - A unit test round-trips a mid-run state and asserts deep equality. It also checks that both copies produce the same future after more ticks and after a field growth that uses the RNG.
  - The state also came back identical across a real Electron restart.
- **Settings:** number format, autosave interval, reduce motion, export/import string, and a double-confirm hard reset that also clears the backup.
- **Narrow screens:** the side panel becomes a bottom sheet and the tool bar shows icons only.
- **Debug panel:** add coins/potatoes/GS, ripen all, speed ×1/×10/×100, skip 1/5/30 min, reset, and RNG seed display.

### Deferred / not done
- The Stats and Skills tabs are placeholders. There's no rate display or next-goal hint yet (both M2).
- There's no headless balance bot yet. I can write one next if you want pacing numbers.
- I haven't tested the Electron close handler by actually clicking X. The page-side save and reload across an Electron restart is tested.

### Calls for the designer
1. The harvest floating number lives 650 ms, which goes past §3.4's "animations ≤ 300 ms" so it stays readable. The pop itself is 300 ms. Nothing blocks input.
2. The Seed Reserve applies per variety. Only Yukon exists now, but this matters from M4.
3. A hidden but still open browser tab keeps running the sim (throttled timers, catch-up capped at 5 s per wake). Only a closed game is frozen. Is that right, or should a hidden tab freeze too?
4. Floating text and the out-of-seed hint scale with field zoom.
5. Tiles are capped at 96 px on screen at default zoom, so a 3×3 field doesn't look huge.

## Questions: Skill Tree, viewable before first Retire (2026-11-28)

The user asked for the Skill Tree ("upgrades") next and wants to be able to look at it before Retire exists (M3). I need the following from the designer, ideally as a GDD update:

1. **Scope:** Ring 0 only, or Rings 0–2 with Rings 1–2 shown as "???" silhouettes? Should buying work now (GS only comes from the debug panel until Retire exists), or should it be view-only with tooltips until M3?
2. **Layout:** each node's connections and position (angle, radius). If positions are left to me, just give me the edges.
3. **Ring 1–2 numbers:** max level, cost (base, growth) and exact effect values for each node, and which nodes are 🪙 run-only leaves.
4. **Fog of war:** when do names show, and are whole rings hidden until their capstone reveals them?
5. **Effects that depend on later systems** (Muscle Memory, Nest Egg, Night Shift, Pocket Sprinkler, Auto-Sell): should I build their data and stat hooks now and leave them inert until Retire and M2 exist?

Meanwhile I'm building the parts that don't depend on these answers: the node data model and ownership, stat integration, and the pan/zoom tree UI shell.

---

## Coder handoff for future sessions (2026-11-28, end of session)

### State of Automation II (GDD v1.5 §4.7, nodes in §6.3)
**Done, tested and committed** (82 tests pass, build clean, smoke-tested in the app):
- Core in `src/core/automation2.ts`:
  - **Tractor**: snake path, continuous `pos`, acts when its centre enters a plot (Harvest → Plant above the reserve → Water), loops, rebuilds the path and resumes from the nearest point when the field grows. `source: 'auto'`.
  - **Combine** (`tractorRows` stat = 3).
  - **Channels**: on interior grid lines; both sides stay watered; also applied at planting time via `channelWaters` in `field.ts`.
  - **Scarecrow**: a plot kind; a farmhand's interval after acting on a target within radius 2 is divided by 1.5; `isCrowImmune` hook for M4.
  - **Crop-duster**: timer and column cursor, waters the column and adds +0.25 growth.
- **Data**:
  - six new upgrades in `upgrades.ts` with their unlock rules, and numbers in `balance.ts` (`upgrades.*`, `automation2`, `unlocks`)
  - nodes `combine_harvester` and `crop_duster` in `skillTree.ts`
  - new stats: `tractorSpeed`, `tractorPlant`, `tractorWater`, `tractorRows`, `channelCount`, `scarecrowCount`, `cropDusterInterval`
- **Save v7**: migration 6 adds `tractor: null`, `channels: []` and `cropDuster`. A round-trip test covers all the new state.
- **UI and rendering**:
  - `placeMode` signal: `'sprinkler' | 'channel' | 'scarecrow'`. Keys 4/5/6 or the toolbar "×N" buttons.
  - Channel placement highlights the nearest grid line; the wheel or **R** switches orientation; drag a channel line to move it.
  - Drag sprinklers and scarecrows to move them.
  - Tractor drawn smoothly; it flips on direction and has no slide on the loop jump. The combine is stretched to 3 rows.
  - A plane flies up the column on each `duster_pass`.
  - Sprites `tractor`, `combine`, `scarecrow`, `channel`, `crop_duster`, each with code-drawn fallbacks.

**Not done yet (next coder session):**
1. **Balance bot** (`scripts/balance.ts`) doesn't know Automation II yet. It already buys the new upgrades, because it buys the cheapest affordable one. It still needs to:
   - place channels on the line that newly waters the most plots
   - place scarecrows centred on the densest farmhand-target area
2. **Re-tune** against the §13 bot targets, using only the three levers (`upgradeCostMultiplier` 0.5–2, `retireMinRunCoins` 15K–50K, Field Size base 25–80). Send the report and final numbers to the designer. Current values: 0.9 / 50K / 45.
3. I only smoke-tested the channel and scarecrow placement UI with scripted calls. A human click-through is worth doing: hover line, R/wheel, drag a channel, drag a scarecrow.

### Gotchas
- **Dev server stale modules:** the native file watcher on this drive missed edits, and a stale module once gave a blank brown page. `vite.config.ts` now polls (`usePolling`). New files under `Assets/sprites/` still need a dev-server restart, because `import.meta.glob` is resolved at startup.
- **Electron file://:** `fetch` of file:// URLs fails there. That's why sprites load through `<img>` (`src/render/sprites.ts`) and small assets such as `click.mp3` are inlined by Vite (under 4 KB).
- **Save safety:** load goes main → backup → new game. Each attempt parses, migrates, hydrates and does a dry-run tick. Bad saves are kept under `spudlike-corrupt-<ts>`. Add a migration for every `SAVE_VERSION` bump; tests use the `SAVE_VERSION` constant.
- **One application per press:** the base game has a single window per press. Firm Grip repeats it via `HoldSession` (`src/core/hold.ts`). Auto resolves per plot (`applyAuto`).
- **Sound:** core emits `farm_action {source}` once per application that changed something. Only `'player'` clicks. Tractor, farmhands and the crop-duster emit `'auto'` or nothing.
- **Tests derive numbers from `BALANCE`**, so retuning doesn't break them. Keep it that way.
- **Windows shell:** `rm` prompts (aliased to `rm -i`), so use `rm -f`. Python writes CRLF in text mode, so watch out when reading file lists back in bash. Heredocs with `$` / backticks inside `python - <<'EOF'` work; complex edits are safer as a `.py` file in the scratchpad.
- **Pushing:** the designer pushes on the user's request. Coder sessions commit locally and ask before any push.
