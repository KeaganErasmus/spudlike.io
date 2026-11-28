# Spudlike

A potato incremental roguelite. You grow potatoes and sell potatoes, and then it gets weird. The design lives in [GDD.md](GDD.md).

**▶ Play online: https://keaganerasmus.github.io/spudlike.io/**

## Requirements

Node 20+ (developed on Node 23).

```sh
npm install
```

## Commands

| What | Command |
|---|---|
| Web dev server (hot reload) at http://localhost:5173 | `npm run dev` |
| Production web build → static site in `dist/` | `npm run build` |
| Preview the production build | `npm run preview` |
| Desktop app (builds, then opens `dist/` in Electron) | `npm run desktop` |
| Desktop app against the dev server (run `npm run dev` first) | `npm run desktop:dev` |
| Unit tests | `npm test` (watch mode: `npm run test:watch`) |
| Typecheck only | `npm run typecheck` |
| Headless balance bot → `balance-report.md` (options: `--seeds 10 --runs 3 --maxMinutes 180 --fixedRetire 25`) | `npm run balance` |

The web build is a plain static site. Host `dist/` anywhere, or open it from disk. Packaging installers (electron-builder) comes in M6.

### Deploying to GitHub Pages

Every push to `main` that changes more than Markdown files runs `.github/workflows/deploy-pages.yml`: tests, build, then deploy to Pages. It can also be started by hand from the Actions tab. One-time setup: repo **Settings → Pages → Source = "GitHub Actions"**. The workflow is written to stay free on a public repo: only `ubuntu-latest`, no schedules or PR runs, superseded runs are cancelled, 10-minute timeouts, and no Electron download.

## Dev tools

In dev builds, press **`** (backquote) to toggle the debug panel. It can add coins, potatoes and Golden Spuds, "earn" 10K run coins (to test Retire), ripen all crops, set game speed to ×1/×10/×100, skip time, reset the game, and show the RNG seed. In dev, the browser console also exposes the driver as `window.spud`.

Hotkeys: **Q** Auto · **1** Plant · **2** Water · **3** Harvest · **4** place a sprinkler (Esc cancels) · **M** mute sound. Holding the mouse button to keep farming needs the Firm Grip skill. Drag a placed sprinkler to move it. Right/middle-drag or two-finger drag pans the field; the wheel or a pinch zooms.

## Layout

```
src/
  core/     Pure deterministic simulation: no DOM, no Pixi. GameState, tick, actions, stats, saves.
  data/     Content and tuning: balance.ts (all numbers), upgrades.ts, varieties.ts …
  game/     Runtime driver: fixed 20 Hz loop, event bus, autosave/backup, UI signals.
  render/   PixiJS field renderer and pointer input (reads state, dispatches actions).
  ui/       Preact DOM UI (reads state, dispatches actions).
electron/   Desktop wrapper (saves and flushes before the window closes).
tests/      Vitest unit tests for the core.
scripts/    balance.ts: the headless balance bot.
```

## Replacing the art

Drop PNGs into `Assets/sprites/` using the file names in [GDD §10.1](GDD.md) (`soil.png`, `crop_3_ready.png`, `farmhand.png`, `icon_coin.png` and so on). Any file that's missing keeps the built-in drawing, so you can replace sprites one at a time. Tile sprites are 96×96 (farmhand 48, icons 64). For pixel art, draw at 48×48 and set `art.pixelArt = true` in `src/data/balance.ts` for crisp nearest-neighbour scaling. Restart `npm run dev` (or rebuild) after adding new files.

## Saves

The game saves to `localStorage` every 10 s, on any purchase, when the tab is hidden, on pagehide, and before the desktop window closes. The previous good save is kept as a backup and loaded automatically if the main save is damaged. Without offline progress, time is frozen while the game is closed. Settings → Backup can export and import a save string.
