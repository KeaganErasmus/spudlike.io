// §11 v1.1 sound effects: one click per player farm action (never for automation or catch-up).
// Web Audio: the clip is decoded once into an AudioBuffer; each click is a new BufferSource with a slight pitch change.
import clickUrl from '../../Assets/click.mp3';
import type { Driver } from './driver';

const THROTTLE_MS = 60;
const PITCH_VARIATION = 0.05;

export class Sfx {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private click: AudioBuffer | null = null;
  private loading: Promise<void> | null = null;
  private lastPlay = 0;

  constructor(private driver: Driver) {}

  /** Wire to the event bus and unlock audio on the first pointer-down (browsers block autoplay until a gesture). */
  start(): void {
    const unlock = () => {
      this.ensureContext();
      void this.ctx?.resume();
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    this.driver.bus.on((e) => {
      if (e.type === 'farm_action' && e.source === 'player') this.playClick();
    });
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.gain = this.ctx.createGain();
    this.gain.connect(this.ctx.destination);
    this.loading = fetch(clickUrl)
      .then((r) => r.arrayBuffer())
      .then((buf) => this.ctx!.decodeAudioData(buf))
      .then((decoded) => {
        this.click = decoded;
      })
      .catch((err) => console.warn('Could not load click sound', err));
  }

  private playClick(): void {
    const st = this.driver.game.state.settings;
    if (st.sfxMuted || st.sfxVolume <= 0) return;
    this.ensureContext();
    const ctx = this.ctx;
    if (!ctx || !this.gain || !this.click) return; // still loading: skip this one
    const now = performance.now();
    if (now - this.lastPlay < THROTTLE_MS) return;
    this.lastPlay = now;
    if (ctx.state === 'suspended') void ctx.resume();
    this.gain.gain.value = Math.max(0, Math.min(1, st.sfxVolume));
    const src = ctx.createBufferSource();
    src.buffer = this.click;
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * PITCH_VARIATION;
    src.connect(this.gain);
    src.start();
  }

  /** For tests / debugging: true once the clip is decoded. */
  get ready(): boolean {
    return this.click !== null;
  }
  get loadingPromise(): Promise<void> | null {
    return this.loading;
  }
}
