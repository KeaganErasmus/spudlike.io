// Runtime driver: fixed 20 Hz sim loop, dispatch, autosave, event draining.
// This is the only place outside src/core that holds the Game; UI and render go through it.
import { signal } from '@preact/signals';
import { BALANCE } from '../data/balance';
import { createGame, drainEvents, newGameState, refreshStats, type Game } from '../core/game';
import { beginTutorial } from '../core/tutorial';
import { randomSeed } from '../core/rng';
import { deserialize, serialize } from '../core/save';
import { fastForward, tick } from '../core/tick';
import { EventBus } from './bus';

const SAVE_KEY = 'spudlike.save';
/** §12.5 backup slot: always holds the previous known-good save. */
const BACKUP_KEY = 'spudlike.save.backup';

/** Never silently destroy a save: anything that fails to load is copied here first. */
function keepCorrupt(text: string): void {
  try {
    localStorage.setItem(`spudlike-corrupt-${Date.now()}`, text);
  } catch {
    /* storage full: nothing more we can do */
  }
}
const STEP = 1 / BALANCE.ticksPerSecond;
/**
 * §12.5 (v0.4): a hidden-but-open game catches up on the FULL real elapsed time.
 * Gaps longer than this use the coarse fast-forward path instead of 20 Hz steps.
 */
const FAST_FORWARD_AFTER_SECONDS = 2;
/** Upper bound on coarse steps per catch-up, so even a week-long gap stays quick (step grows instead). */
const MAX_FAST_FORWARD_STEPS = 20_000;

export class Driver {
  game: Game;
  readonly bus = new EventBus();
  /** Bumped whenever state may have changed; UI components read it to re-render. */
  readonly revision = signal(0);
  /** Debug game speed multiplier. */
  speed = 1;
  paused = false;

  private acc = 0;
  private last = 0;
  private sinceSave = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Last save text we know parses (we wrote it or loaded it). Becomes the backup on the next save. */
  private lastGood: string | null = null;
  private startupToast: string | null = null;

  constructor() {
    this.game = this.loadOrNew();
  }

  /**
   * §12.5: auto-load the main save, fall back to the backup, else a new game. No "Continue?" prompt.
   * Each attempt covers parse, migrate AND hydrate (createGame + a dry-run tick), so a save that parses
   * but crashes the sim is also caught. Bad saves are kept under `spudlike-corrupt-<timestamp>`.
   */
  private loadOrNew(): Game {
    const read = (k: string): string | null => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    };
    const attempt = (text: string): Game => {
      const g = createGame(deserialize(text));
      // Dry run on a throwaway copy: catches saves that load but break the simulation.
      tick(createGame(deserialize(text)), 1 / BALANCE.ticksPerSecond);
      return g;
    };
    const main = read(SAVE_KEY);
    if (main) {
      try {
        const g = attempt(main);
        this.lastGood = main;
        return g;
      } catch (err) {
        console.error('Main save failed to load', err);
        keepCorrupt(main);
      }
    }
    const backup = read(BACKUP_KEY);
    if (backup) {
      try {
        const g = attempt(backup);
        this.lastGood = backup;
        if (main) this.startupToast = 'Your save was damaged, so the backup was loaded.';
        return g;
      } catch (err) {
        console.error('Backup save failed to load', err);
        keepCorrupt(backup);
      }
    }
    if (main) this.startupToast = 'Your save could not be read, so a new farm was started. The old save was kept.';
    return createGame(beginTutorial(newGameState(randomSeed(), Date.now())));
  }

  /** Used by the error screen: switch to the backup save (or a fresh game), keeping the current save. */
  recoverFromCrash(): void {
    try {
      const main = localStorage.getItem(SAVE_KEY);
      if (main) keepCorrupt(main);
      const backup = localStorage.getItem(BACKUP_KEY);
      localStorage.removeItem(SAVE_KEY);
      if (backup) localStorage.setItem(SAVE_KEY, backup);
    } catch (err) {
      console.error('recover failed', err);
    }
  }

  start(): void {
    this.last = performance.now();
    // setInterval keeps running (throttled) in background tabs, unlike requestAnimationFrame.
    this.timer = setInterval(() => this.loop(), 1000 / BALANCE.ticksPerSecond);
    const saveNow = () => this.save();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveNow();
      else this.loop(); // catch up immediately when the tab comes back
    });
    window.addEventListener('pagehide', saveNow);
    window.addEventListener('beforeunload', saveNow);
    // Electron's main process calls this before letting the window close (§12.5).
    (window as unknown as { __spudlikeSave?: () => boolean }).__spudlikeSave = () => this.save();
    // Delay so the UI's bus subscriptions (Preact effects run after the first paint) exist.
    const toast = this.startupToast;
    this.startupToast = null;
    if (toast) setTimeout(() => this.bus.emit({ type: 'toast', text: toast, kind: 'warn' }), 500);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private loop(): void {
    const now = performance.now();
    let elapsed = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    if (this.paused) return;
    const simSeconds = elapsed * this.speed;
    if (elapsed > FAST_FORWARD_AFTER_SECONDS) {
      // Throttled background tab / sleeping laptop: catch up in coarse steps at 100% efficiency.
      const step = Math.max(1, simSeconds / MAX_FAST_FORWARD_STEPS);
      fastForward(this.game, simSeconds, step);
      this.flush();
      elapsed = Math.min(elapsed, 1); // don't trigger an autosave storm
    } else this.acc += simSeconds;
    let steps = 0;
    // At high debug speeds, take bigger steps rather than thousands of small ones.
    const step = this.speed > 10 ? STEP * (this.speed / 10) : STEP;
    while (this.acc >= step) {
      tick(this.game, step);
      this.acc -= step;
      steps++;
    }
    if (steps > 0) this.flush();

    this.sinceSave += elapsed;
    if (this.sinceSave >= this.game.state.settings.autosaveSeconds) this.save();
  }

  /** Run a state-changing action (from UI or input), then flush events. */
  dispatch<T>(fn: (g: Game) => T): T {
    const r = fn(this.game);
    this.flush();
    return r;
  }

  private flush(): void {
    let purchase = false;
    for (const e of drainEvents(this.game)) {
      this.bus.emit(e);
      // §12.5 / §5.1a step 6: save immediately on purchases, Retire and Start New Farm.
      if (e.type === 'buy' || e.type === 'skill_bought' || e.type === 'retire' || e.type === 'new_farm') purchase = true;
      if (e.type === 'unlock' && e.what.startsWith('ring')) this.bus.emit({ type: 'toast', text: `A new ring of the Skill Tree is revealed!`, kind: 'good' });
      if (e.type === 'tutorial_done' && !e.skipped)
        this.bus.emit({ type: 'toast', text: "Grandma sent 3 potatoes. Go on, dear, you've got this.", kind: 'good' });
      if (e.type === 'grandma') this.bus.emit({ type: 'toast', text: 'Grandma sent a potato. She believes in you.', kind: 'good' });
    }
    this.revision.value++;
    if (purchase) this.save(); // §12.5: save immediately on any purchase
  }

  /** Write the save. The previous known-good save is moved to the backup slot first. Returns success. */
  save(): boolean {
    this.sinceSave = 0;
    try {
      this.game.state.lastSaved = Date.now();
      const text = serialize(this.game.state);
      if (this.lastGood && this.lastGood !== text) localStorage.setItem(BACKUP_KEY, this.lastGood);
      localStorage.setItem(SAVE_KEY, text);
      this.lastGood = text;
      this.bus.emit({ type: 'saved' });
      return true;
    } catch (err) {
      console.error('Save failed', err);
      this.bus.emit({ type: 'toast', text: 'Saving failed!', kind: 'warn' });
      return false;
    }
  }

  /** Replace the whole state (import / hard reset). */
  replaceState(state: ReturnType<typeof newGameState>): void {
    this.game = createGame(state);
    refreshStats(this.game);
    this.acc = 0;
    this.save();
    this.bus.emit({ type: 'loaded' });
    this.flush();
  }

  hardReset(): void {
    this.lastGood = null; // don't keep the old save as a backup
    try {
      localStorage.removeItem(BACKUP_KEY);
    } catch {
      /* ignore */
    }
    this.replaceState(beginTutorial(newGameState(randomSeed(), Date.now()))); // §3.6: a hard reset replays the tutorial
  }

  /** Debug: advance N seconds in coarse steps. */
  skip(seconds: number): void {
    fastForward(this.game, seconds, 1);
    this.flush();
  }
}

export const driver = new Driver();
