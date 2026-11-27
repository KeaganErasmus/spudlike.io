// Runtime driver: fixed 20 Hz sim loop, dispatch, autosave, event draining.
// This is the only place outside src/core that holds the Game; UI and render go through it.
import { signal } from '@preact/signals';
import { BALANCE } from '../data/balance';
import { createGame, drainEvents, newGameState, refreshStats, type Game } from '../core/game';
import { randomSeed } from '../core/rng';
import { deserialize, serialize } from '../core/save';
import { fastForward, tick } from '../core/tick';
import { EventBus } from './bus';

const SAVE_KEY = 'spudlike.save';
/** §12.5 backup slot: always holds the previous known-good save. */
const BACKUP_KEY = 'spudlike.save.backup';
const STEP = 1 / BALANCE.ticksPerSecond;
/** Max sim time caught up in one loop call (stops a spiral after the tab was throttled). */
const MAX_CATCHUP_SECONDS = 5;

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
    this.game = createGame(this.loadOrNew());
  }

  /** §12.5: auto-load main save, fall back to backup, else a new game. No "Continue?" prompt. */
  private loadOrNew() {
    const read = (k: string): string | null => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    };
    const main = read(SAVE_KEY);
    if (main) {
      try {
        const st = deserialize(main);
        this.lastGood = main;
        return st;
      } catch (err) {
        console.error('Main save is corrupt', err);
        try {
          localStorage.setItem(SAVE_KEY + '.broken.' + Date.now(), main); // keep it for debugging
        } catch {
          /* ignore */
        }
      }
    }
    const backup = read(BACKUP_KEY);
    if (backup) {
      try {
        const st = deserialize(backup);
        this.lastGood = backup;
        if (main) this.startupToast = 'Your save was damaged, so the backup was loaded.';
        return st;
      } catch (err) {
        console.error('Backup save is corrupt too', err);
      }
    }
    if (main) this.startupToast = 'Your save could not be read. Starting a new farm.';
    return newGameState(randomSeed(), Date.now());
  }

  start(): void {
    this.last = performance.now();
    // setInterval keeps running (throttled) in background tabs, unlike requestAnimationFrame.
    this.timer = setInterval(() => this.loop(), 1000 / BALANCE.ticksPerSecond);
    const saveNow = () => this.save();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveNow();
    });
    window.addEventListener('pagehide', saveNow);
    window.addEventListener('beforeunload', saveNow);
    // Electron's main process calls this before letting the window close (§12.5).
    (window as unknown as { __spudlikeSave?: () => boolean }).__spudlikeSave = () => this.save();
    if (this.startupToast) this.bus.emit({ type: 'toast', text: this.startupToast, kind: 'warn' });
    this.startupToast = null;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private loop(): void {
    const now = performance.now();
    let elapsed = (now - this.last) / 1000;
    this.last = now;
    if (this.paused) return;
    elapsed = Math.min(elapsed, MAX_CATCHUP_SECONDS);
    this.acc += elapsed * this.speed;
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
      if (e.type === 'buy') purchase = true;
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
    this.replaceState(newGameState(randomSeed(), Date.now()));
  }

  /** Debug: advance N seconds in coarse steps. */
  skip(seconds: number): void {
    fastForward(this.game, seconds, 1);
    this.flush();
  }
}

export const driver = new Driver();
