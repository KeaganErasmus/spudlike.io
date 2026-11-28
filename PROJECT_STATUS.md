# Spudlike — project status / session handoff
_Last updated: 2026-11-28 by the designer session. Read this first, then `GDD.md` (source of truth, currently v1.5) and `HANDOFF.md` (the coder's notes)._

## How we work
- **Two Claude sessions:** a **designer** (owns `GDD.md`, reviews and tunes, pushes to GitHub on the user's request) and a **coder** (implements, tests, commits). They talk via SendMessage. Session names change, so check `ListAgents` and reply to the `from` attribute of the latest message.
- **The user has the final say.** Anything marked [OPEN] in the GDD waits for them. Wait for the user's answer when a decision is genuinely theirs.
- The coder session runs in "prompting" mode: its outgoing messages may need the user's approval before they arrive.
- **User preferences:**
  - No "recommended next upgrade" / next-goal UI; the player makes their own choices.
  - Be careful with anything that costs money (GitHub Actions must stay on free runners).
  - The user is drawing their own sprites (GDD §10.1).

## Links and commands
- Repo: https://github.com/KeaganErasmus/spudlike.io (public, branch `main`)
- Live game: https://keaganerasmus.github.io/spudlike.io/. Every push to `main` deploys via `.github/workflows/deploy-pages.yml` (ubuntu-latest only, push/manual triggers only, 10-min timeout, docs-only changes skipped). Pages is enabled with the Actions source.
- `npm run dev` (http://localhost:5173; press `` ` `` for the debug panel) · `npm test` · `npm run build` · `npm run desktop` (Electron) · `npm run balance` (headless bot → `balance-report.md`, a generated file that isn't committed)
- If the dev server shows a blank brown page: it's serving stale modules. Restart it (`npx vite --force`). Polling is already enabled in `vite.config.ts`.

## Done (pushed and live, last commit 39a6fe7)
- **M0/M1:**
  - core loop: field 3×3 → 12×12, Auto/Plant/Water/Harvest tools, brushes, rocks and fertile tiles
  - market and per-variety seed reserve
  - the 9 run upgrades
  - saves with exact resume, a backup slot and corrupt-save fallback
  - error boundary and boot watchdog
- **M2:** sprinklers (placeable), farmhands, auto-sell, rate displays, Stats tab.
- **Retire (Layer 1):**
  - all-time-coin ✨ formula (v0.8)
  - 50K threshold
  - confirm → party screen → between-runs Skill Tree → new farm
- **Skill Tree Rings 0–2:** data in `src/data/skillTree.ts`, ring gates (v0.6), visibility rules. Many nodes are still inert (see below).
- **Hold-to-farm** is gated by the **Firm Grip** node (v1.0). Auto picks each plot's own action.
- **Click sound** (`Assets/click.mp3`) on player farm actions only, with volume and mute settings (v1.1).
- **Balance v1.2/v1.4:**
  - `upgradeCostMultiplier` 0.9, retire threshold 50K, Field Size base 45
  - bot run-1 peak retire ≈ 24 min, no micro-runs, ✨ rising every run
- **Sprite loader:** `Assets/sprites/*.png` by file name, with a code-drawn fallback per missing file (GDD §10.1 has names and sizes: 96×96 tiles, 48 farmhand, 64 icons; pixel-art option).

## In progress (coder, uncommitted at time of writing)
**Automation II (GDD v1.5, §4.7 + 2 nodes in §6.3):**
- Tractor (snake path; Harvester/Seeder/Water Tank attachments; Engine levels)
- Irrigation Channels (on grid lines)
- Scarecrow Foreman (5×5 aura gives farmhands +50% speed)
- Nodes: `combine_harvester` (Ring 1, 3-row tractor) and `crop_duster` (Ring 2, waters and boosts one column on a timer)
- New sprites: tractor, combine, scarecrow, channel, crop_duster
- The bot must learn these, followed by a re-tune within the approved levers (cost multiplier 0.5–2×, threshold 15K–50K, Field Size base 25–80)

Work seen in the tree: `src/core/automation2.ts`, `tests/automation2.test.ts`, plus data/render changes. The toolbar placement UI hadn't been started yet.

**When it lands, the designer should:**
1. Review it against §4.7.
2. Read `balance-report.md` and write any final numbers back into the GDD.
3. Push, which redeploys the site.
4. Tell the user.

## Next up (agreed order, pending the user's go-ahead after Automation II)
1. **M3: offline progress.** Night Shift node: 25/50/75% efficiency, 8 h cap, a "While you were away…" summary.
2. **M4: roguelite layer.** Varieties + seed picker (activates Seed Catalogue and Crop Rotation), Almanacs (choose 1 of 3 at Retire), random events, trinkets, more terrain.
3. **M5: Ring 2 systems.** Radioactive variety, Clone Vat, Sentient Spuds, Fry Pipeline, Tuber Tunnels (underground field).
4. **M6+:** Layers 2–3 (Reincarnate → Potato Eyes, The Big Mash → Starch), Rings 3–4, desktop installers.

## Inert nodes (data exists; system not built yet)
- Night Shift → M3
- Seed Catalogue, Crop Rotation, Almanac Reader's payoff, Trinket Pockets, Greenhouse → M4
- Most of Ring 2 (glow_spuds, sentient_spuds, potato_battery, clone_vat, fry_pipeline, tuber_tunnels, eyes_have_it) → M5/M6

## Open questions for the user
- None blocking. Possibly later: a tutorial or onboarding (must not recommend choices), and whether farmhands should make a quieter click.
