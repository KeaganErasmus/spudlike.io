// Pixi field renderer + pointer input. Reads state and draws; input goes through driver.dispatch (§12.2 rule 4).
import { Application, Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { loadSprites, textures, type SpriteName } from './sprites';
// Lets Pixi run under the strict production CSP (no eval).
import 'pixi.js/unsafe-eval';
import { BALANCE } from '../data/balance';
import { VARIETIES } from '../data/varieties';
import { applyAuto, autoActionFor, largestBrushLevel } from '../core/actions';
import { brushRect, getPlot, key } from '../core/field';
import { HoldSession, holdRepeatInterval } from '../core/hold';
import type { Plot } from '../core/types';
import type { Driver } from '../game/driver';
import type { BusEvent } from '../game/bus';
import { channelOrient, hover, osReduceMotion, placeMode, tutorialAnchor } from '../game/uiState';
import { tutorialAcceptsPlot, tutorialPlot } from '../core/tutorial';
import { moveSprinkler, placeSprinkler, sprinklersInHand } from '../core/automation';
import {
  channelsInHand,
  moveChannel,
  moveScarecrow,
  placeChannel,
  placeScarecrow,
  scarecrowsInHand,
  tractorPath,
  tractorRows,
} from '../core/automation2';
import { isInteriorLine } from '../core/field';

const T = BALANCE.field.tileSize;
const MAX_TILE_SCREEN = 96;
const POP_MS = BALANCE.juice.maxAnimMs;
const FLOAT_MS = 650;

// ───────────── colours ─────────────
const C = {
  soil: 0x8a5a33,
  soilDry: 0xa98157, // planted, not watered: pale
  soilWet: 0x5b3a21,
  fertileTint: 0x6e4424,
  rock: 0x8d8d8f,
  rockDark: 0x6b6b6e,
  rockLight: 0xb4b4b6,
  mound: 0x6d4527,
  leaf: 0x5fa34a,
  leafDark: 0x3f7e33,
  flower: 0xf4f0e6,
  flowerCentre: 0xf2c94c,
  brush: 0xfff3c4,
  sparkle: 0xfff6b0,
};

/** Deterministic per-tile colour noise so the field doesn't look sterile (§10). */
function noise(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function shade(color: number, f: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((color >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((color >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((color & 255) * f)));
  return (r << 16) | (g << 8) | b;
}

function stageOf(p: Extract<Plot, { kind: 'crop' }>): number {
  if (p.progress >= 1) return 3;
  if (p.progress >= 0.66) return 2;
  if (p.progress >= 0.33) return 1;
  return 0;
}

function plotKey(p: Plot): string {
  switch (p.kind) {
    case 'soil':
      return `s${p.fertile ? 'f' : ''}`;
    case 'rock':
      return `r${p.hits}${p.fertile ? 'f' : ''}`;
    case 'sprinkler':
      return `k${p.fertile ? 'f' : ''}`;
    case 'scarecrow':
      return `w${p.fertile ? 'f' : ''}`;
    case 'crop':
      return `c${p.fertile ? 'f' : ''}${p.watered ? 'w' : ''}${stageOf(p)}${p.variety}`;
  }
}

interface TileView {
  root: Container; // positioned at tile centre
  ground: Graphics;
  /** §10.1 sprite layers; each is hidden when its PNG is missing (the Graphics fallback draws instead). */
  groundSpr: Sprite;
  fertSpr: Sprite;
  /** Everything that bounces/pops: potato_peek sprite, code-drawn crop, crop/rock/sprinkler sprite. */
  cropLayer: Container;
  peekSpr: Sprite;
  crop: Graphics;
  cropSpr: Sprite;
  key: string;
  popUntil: number;
  phase: number;
}

/** Show `tex` on `spr` at `size` units (centred), or hide it. Returns whether a texture was shown. */
function showSprite(spr: Sprite, tex: Texture | undefined, size: number): boolean {
  if (!tex) {
    spr.visible = false;
    return false;
  }
  spr.texture = tex;
  spr.visible = true;
  spr.width = size;
  spr.height = size;
  spr.tint = 0xffffff;
  return true;
}

const newSprite = (): Sprite => {
  const s = new Sprite();
  s.anchor.set(0.5);
  s.visible = false;
  return s;
};

const CROP_SPRITES: SpriteName[] = ['crop_0_seed', 'crop_1_sprout', 'crop_2_leafy', 'crop_3_ready'];

interface Floater {
  text: Container;
  born: number;
  life: number;
  vy: number;
}

export class FieldView {
  private app = new Application();
  private world = new Container();
  private tileLayer = new Container();
  private overlay = new Graphics();
  private fxLayer = new Container();
  /** §3.6 tutorial: overgrown weeds over every tile except the centre, and their clearing "poof". */
  private weedLayer = new Container();
  private weedKey = '';
  private weedClear: { start: number } | null = null;
  private tiles = new Map<string, TileView>();
  private floaters: Floater[] = [];
  private layoutKey = '';

  // camera: tile screen size and pan offset (screen px)
  private zoom = 1; // multiplier on the fitted scale
  private pan = { x: 0, y: 0 };

  // input
  /**
   * §3.4 one press of the pointer. The session's window holds plots already acted on: one action per plot per window.
   * Without Firm Grip the whole press is one window; with it (v1.0) the brush repeats at the node's rate while held.
   */
  private painting: {
    id: number;
    session: HoldSession;
    last: [number, number] | null;
    seedHintShown: boolean;
  } | null = null;
  /** §3.4 v0.9: harvest floaters within floaterMergeMs merge into one "+N 🥔". */
  private pendingHarvest: { sum: number; xs: number; ys: number; n: number; start: number } | null = null;
  /** Dragging a placed sprinkler or scarecrow to a new plot (§4.5, §4.7.3). */
  private objectDrag: { id: number; from: [number, number]; kind: 'sprinkler' | 'scarecrow' } | null = null;
  /** Dragging a placed irrigation channel to another grid line (§4.7.2). */
  private channelDrag: { id: number; index: number } | null = null;
  // §4.7 layers: channels sit on the grid lines; vehicles (tractor, crop-duster) drive above everything.
  private channelLayer = new Container();
  private channelKey = '';
  private vehicleLayer = new Container();
  private tractorView: { obj: Container; rows: number; sprite: boolean; facing: 1 | -1 } | null = null;
  private planes: Array<{ obj: Container; x: number; start: number }> = [];
  // Farmhand figures (§4.5): visual only; they hop to wherever the sim says they acted.
  private handLayer = new Container();
  private handViews: Array<{ g: Container; fromX: number; fromY: number; toX: number; toY: number; start: number }> = [];
  private pointers = new Map<number, { x: number; y: number }>();
  private gesture: { dist: number; zoom: number; cx: number; cy: number; panX: number; panY: number } | null = null;
  private mousePan: { id: number; x: number; y: number; panX: number; panY: number } | null = null;
  private cursor: { x: number; y: number } | null = null;
  private lastSeedHint = 0;

  constructor(
    private driver: Driver,
    private host: HTMLElement,
  ) {}

  async init(): Promise<void> {
    await this.app.init({
      resizeTo: this.host,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });
    this.host.appendChild(this.app.canvas);
    this.app.canvas.style.touchAction = 'none';
    this.world.addChild(this.tileLayer, this.weedLayer, this.channelLayer, this.overlay, this.handLayer, this.vehicleLayer, this.fxLayer);
    this.app.stage.addChild(this.world);
    this.bindInput();
    this.driver.bus.on((e) => this.onEvent(e));
    this.app.ticker.add(() => this.frame());
    loadSprites()
      .then(() => {
        for (const tv of this.tiles.values()) tv.key = ''; // force redraw with sprites
        for (const v of this.handViews) v.g.destroy();
        this.handViews = [];
        this.channelKey = '';
        this.tractorView?.obj.destroy();
        this.tractorView = null;
      })
      .catch((err) => console.warn('Sprite loading failed; using built-in art', err));
  }

  private get reduceMotion(): boolean {
    return osReduceMotion.value || this.driver.game.state.settings.reduceMotion;
  }

  // ───────────── layout / camera ─────────────

  /** Fitted tile screen size before zoom. */
  private fitTile(): number {
    const f = this.driver.game.state.field;
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const fit = (Math.min(w, h) * 0.92) / f.size;
    return Math.min(MAX_TILE_SCREEN, Math.max(BALANCE.field.minTileScreenSize, fit));
  }

  private applyCamera(): void {
    const f = this.driver.game.state.field;
    const tile = this.fitTile() * this.zoom;
    const s = tile / T;
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const fieldPx = f.size * tile;
    // Clamp pan so the field can't be lost off-screen.
    const maxPanX = Math.max(0, (fieldPx - w) / 2 + tile);
    const maxPanY = Math.max(0, (fieldPx - h) / 2 + tile);
    this.pan.x = Math.max(-maxPanX, Math.min(maxPanX, this.pan.x));
    this.pan.y = Math.max(-maxPanY, Math.min(maxPanY, this.pan.y));
    this.world.scale.set(s);
    this.world.position.set((w - fieldPx) / 2 + this.pan.x, (h - fieldPx) / 2 + this.pan.y);
  }

  /** Rebuild tile views when the field's shape changes. Re-centring is purely visual (GDD v0.2). */
  private syncLayout(): void {
    const f = this.driver.game.state.field;
    const lk = `${f.minX},${f.minY},${f.size}`;
    if (lk === this.layoutKey) return;
    const sizeChanged = !this.layoutKey.endsWith(`,${f.size}`);
    this.layoutKey = lk;
    for (const tv of this.tiles.values()) tv.root.destroy({ children: true });
    this.tiles.clear();
    for (let y = f.minY; y < f.minY + f.size; y++) {
      for (let x = f.minX; x < f.minX + f.size; x++) {
        const root = new Container();
        root.position.set((x - f.minX + 0.5) * T, (y - f.minY + 0.5) * T);
        const ground = new Graphics();
        const groundSpr = newSprite();
        const fertSpr = newSprite();
        const cropLayer = new Container();
        const peekSpr = newSprite();
        const crop = new Graphics();
        const cropSpr = newSprite();
        // peek sits under the bush whichever of them is a sprite
        cropLayer.addChild(peekSpr, crop, cropSpr);
        root.addChild(ground, groundSpr, fertSpr, cropLayer);
        this.tileLayer.addChild(root);
        this.tiles.set(key(x, y), {
          root,
          ground,
          groundSpr,
          fertSpr,
          cropLayer,
          peekSpr,
          crop,
          cropSpr,
          key: '',
          popUntil: 0,
          phase: noise(x, y) * Math.PI * 2,
        });
      }
    }
    if (sizeChanged) {
      this.zoom = 1;
      this.pan = { x: 0, y: 0 };
    }
  }

  /** Screen (client) point → plot coords, or null if outside the field. */
  private toPlot(clientX: number, clientY: number): [number, number] | null {
    const rect = this.app.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const s = this.world.scale.x;
    const lx = (sx - this.world.position.x) / s;
    const ly = (sy - this.world.position.y) / s;
    const f = this.driver.game.state.field;
    const x = Math.floor(lx / T) + f.minX;
    const y = Math.floor(ly / T) + f.minY;
    if (x < f.minX || y < f.minY || x >= f.minX + f.size || y >= f.minY + f.size) return null;
    return [x, y];
  }

  private plotCentreLocal(x: number, y: number): [number, number] {
    const f = this.driver.game.state.field;
    return [(x - f.minX + 0.5) * T, (y - f.minY + 0.5) * T];
  }

  // ───────────── drawing ─────────────

  private drawTile(tv: TileView, x: number, y: number, p: Plot): void {
    const g = tv.ground;
    const c = tv.crop;
    g.clear();
    c.clear();
    const n = 0.92 + noise(x, y) * 0.16;
    let base = C.soil;
    if (p.kind === 'crop') base = p.watered ? C.soilWet : C.soilDry;
    if (p.fertile) base = shade(base, 0.82);
    const h = T / 2 - 1.5; // keeps the ~1.5 px gap between tiles
    tv.peekSpr.visible = false;
    tv.cropSpr.visible = false;
    // Ground: soil / soil_dry / soil_wet sprite, or the code-drawn plot.
    const groundName: SpriteName = p.kind === 'crop' ? (p.watered ? 'soil_wet' : 'soil_dry') : 'soil';
    if (showSprite(tv.groundSpr, textures[groundName], h * 2)) {
      if (p.fertile) tv.groundSpr.tint = 0xd1d1d1; // fertile soil is a little darker
    } else {
      g.roundRect(-h, -h, h * 2, h * 2, 6).fill(shade(base, n));
      // furrows
      for (let i = -1; i <= 1; i++) g.rect(-h + 6, i * 11 - 1, h * 2 - 12, 2).fill({ color: 0x000000, alpha: 0.07 });
    }
    // Fertile marking: fertile.png overlay, or the code-drawn sparkle (§8.1).
    if (p.fertile) {
      if (!showSprite(tv.fertSpr, textures.fertile, T)) {
        const sx = h - 9;
        const sy = -h + 9;
        g.moveTo(sx - 4, sy).lineTo(sx + 4, sy).moveTo(sx, sy - 4).lineTo(sx, sy + 4).stroke({ width: 1.5, color: C.sparkle, alpha: 0.9 });
      }
    } else tv.fertSpr.visible = false;

    if (p.kind === 'rock') {
      const name: SpriteName = p.hits >= 2 ? 'rock_hit2' : p.hits >= 1 ? 'rock_hit1' : 'rock';
      if (showSprite(tv.cropSpr, textures[name] ?? textures.rock, T)) return; // hit sprites are optional
      c.ellipse(0, 3, 16, 12).fill(C.rockDark);
      c.ellipse(-1, 0, 15, 11).fill(C.rock);
      c.ellipse(-5, -4, 5, 3).fill({ color: C.rockLight, alpha: 0.8 });
      // cracks per hit
      if (p.hits >= 1) c.moveTo(-2, -9).lineTo(1, -2).lineTo(-3, 4).stroke({ width: 1.5, color: 0x444448 });
      if (p.hits >= 2) c.moveTo(8, -6).lineTo(4, 1).lineTo(9, 7).stroke({ width: 1.5, color: 0x444448 });
      return;
    }
    if (p.kind === 'scarecrow') {
      if (showSprite(tv.cropSpr, textures.scarecrow, T)) return;
      // §4.7.3 scarecrow: post, crossbar, straw body, pumpkin-ish head, hat
      c.rect(-1.5, -6, 3, 22).fill(0x7a5230);
      c.rect(-14, -4, 28, 3).fill(0x7a5230);
      c.roundRect(-8, -4, 16, 14, 4).fill(0xc0392b);
      c.circle(0, -11, 6).fill(0xf2d16b);
      c.circle(-2, -12, 1).fill(0x3a2412);
      c.circle(2, -12, 1).fill(0x3a2412);
      c.ellipse(0, -16, 9, 2.5).fill(0x8d6e3f);
      c.rect(-4, -21, 8, 5).fill(0x8d6e3f);
      return;
    }
    if (p.kind === 'sprinkler') {
      if (showSprite(tv.cropSpr, textures.sprinkler, T)) return;
      // §3.2 sprinkler object: a little blue head on a post with spray arcs.
      c.rect(-2, -2, 4, 14).fill(0x6b6b6e);
      c.ellipse(0, 12, 9, 4).fill({ color: 0x000000, alpha: 0.18 });
      c.circle(0, -4, 8).fill(0x3d8fd6);
      c.circle(-2, -6, 3).fill({ color: 0xffffff, alpha: 0.5 });
      for (const a of [-2.4, -1.57, -0.7]) {
        c.moveTo(Math.cos(a) * 11, -4 + Math.sin(a) * 11)
          .lineTo(Math.cos(a) * 17, -4 + Math.sin(a) * 17)
          .stroke({ width: 2, color: 0x9fd3ff, alpha: 0.8 });
      }
      return;
    }
    if (p.kind !== 'crop') return;

    const stage = stageOf(p);
    if (stage === 3) {
      // potato_peek is drawn light grey/white and tinted per variety
      if (showSprite(tv.peekSpr, textures.potato_peek, T)) tv.peekSpr.tint = VARIETIES[p.variety].color;
    }
    if (showSprite(tv.cropSpr, textures[CROP_SPRITES[stage]], T)) {
      if (stage === 3 && !tv.peekSpr.visible) {
        const col = VARIETIES[p.variety].color; // code-drawn potato under a sprite bush
        c.ellipse(6, 14, 8, 5.5).fill(col);
      }
      return;
    }
    if (stage === 0) {
      c.ellipse(0, 6, 11, 6).fill(C.mound);
      c.ellipse(-3, 4, 4, 2).fill({ color: 0xffffff, alpha: 0.08 });
    } else if (stage === 1) {
      c.ellipse(0, 9, 9, 4).fill(C.mound);
      c.moveTo(0, 9).lineTo(0, -2).stroke({ width: 2, color: C.leafDark });
      c.ellipse(-5, -2, 5, 3).fill(C.leaf);
      c.ellipse(5, -4, 5, 3).fill(C.leaf);
    } else {
      // leafy bush (stage 2) / flowering (stage 3)
      if (stage === 3 && !tv.peekSpr.visible) {
        const col = VARIETIES[p.variety].color;
        c.ellipse(6, 14, 8, 5.5).fill(col); // potato peeking out
        c.circle(4, 13, 1).fill(shade(col, 0.6));
        c.circle(8, 15, 1).fill(shade(col, 0.6));
      }
      c.circle(-8, 2, 9).fill(C.leafDark);
      c.circle(8, 2, 9).fill(C.leafDark);
      c.circle(0, -5, 11).fill(C.leaf);
      c.circle(-6, 4, 7).fill(C.leaf);
      c.circle(6, 4, 7).fill(C.leaf);
      if (stage === 3) {
        for (const [fx, fy] of [
          [-7, -6],
          [5, -10],
          [8, 1],
        ] as const) {
          c.circle(fx, fy, 3.5).fill(C.flower);
          c.circle(fx, fy, 1.4).fill(C.flowerCentre);
        }
      }
    }
  }

  /** Sprinkler coverage square centred on (x, y). */
  private drawCoverage(x: number, y: number, ok: boolean, radius?: number): void {
    const g = this.driver.game;
    const f = g.state.field;
    const r = radius ?? Math.floor(g.stats.sprinklerRadius);
    const x0 = (Math.max(f.minX, x - r) - f.minX) * T;
    const y0 = (Math.max(f.minY, y - r) - f.minY) * T;
    const x1 = (Math.min(f.minX + f.size - 1, x + r) - f.minX + 1) * T;
    const y1 = (Math.min(f.minY + f.size - 1, y + r) - f.minY + 1) * T;
    const col = ok ? 0x7cc4ff : 0xff8a7a;
    this.overlay.roundRect(x0 + 1, y0 + 1, x1 - x0 - 2, y1 - y0 - 2, 7).fill({ color: col, alpha: 0.12 }).stroke({ width: 2, color: col, alpha: 0.8 });
  }

  private drawOverlay(): void {
    const o = this.overlay;
    o.clear();
    if (!this.cursor) return;
    const g = this.driver.game;
    const at = this.toPlot(this.cursor.x, this.cursor.y);
    if (!at) return;
    // Placement / move / hover shows the area an object covers.
    const here = getPlot(g.state.field, at[0], at[1]);
    const mode = placeMode.value;
    if (mode === 'channel' || this.channelDrag) {
      const orient = this.channelDrag ? g.state.channels[this.channelDrag.index]?.orient ?? channelOrient.value : channelOrient.value;
      const line = this.nearestLine(orient);
      if (line !== null) this.drawChannelLine(o, orient, line, this.channelLineFree(orient, line));
      return;
    }
    const dragKind = this.objectDrag?.kind;
    if (mode === 'sprinkler' || dragKind === 'sprinkler') {
      this.drawCoverage(at[0], at[1], here?.kind === 'soil');
      return;
    }
    if (mode === 'scarecrow' || dragKind === 'scarecrow') {
      this.drawCoverage(at[0], at[1], here?.kind === 'soil', BALANCE.automation2.scarecrowRadius);
      return;
    }
    if (!this.painting && here?.kind === 'sprinkler') {
      this.drawCoverage(at[0], at[1], true);
      return;
    }
    if (!this.painting && here?.kind === 'scarecrow') {
      this.drawCoverage(at[0], at[1], true, BALANCE.automation2.scarecrowRadius);
      return;
    }
    // §3.6: during the tutorial only the target plot shows a brush.
    if (!tutorialAcceptsPlot(g.state, at[0], at[1])) return;
    // §3.4 v1.6: farming is always Auto; hover shows the largest of the three brushes.
    const level = largestBrushLevel(g);
    if (level === 0 && !autoActionFor(here)) {
      // 1×1 Auto over something it can't act on: thin outline of the tile only.
      const [lx, ly] = this.plotCentreLocal(at[0], at[1]);
      o.roundRect(lx - T / 2 + 1, ly - T / 2 + 1, T - 2, T - 2, 6).stroke({ width: 1.5, color: C.brush, alpha: 0.35 });
      return;
    }
    const r = brushRect(g.state.field, level, at[0], at[1]);
    const f = g.state.field;
    const x0 = (r.x0 - f.minX) * T;
    const y0 = (r.y0 - f.minY) * T;
    const w = (r.x1 - r.x0 + 1) * T;
    const h = (r.y1 - r.y0 + 1) * T;
    o.roundRect(x0 + 1, y0 + 1, w - 2, h - 2, 7).fill({ color: C.brush, alpha: 0.08 }).stroke({ width: 2, color: C.brush, alpha: 0.6 });
  }

  private frame(): void {
    const g = this.driver.game;
    this.syncLayout();
    this.applyCamera();
    const now = performance.now();
    const rm = this.reduceMotion;
    const f = g.state.field;
    for (let y = f.minY; y < f.minY + f.size; y++) {
      for (let x = f.minX; x < f.minX + f.size; x++) {
        const k = key(x, y);
        const tv = this.tiles.get(k);
        const p = f.plots[k];
        if (!tv || !p) continue;
        const pk = plotKey(p);
        if (pk !== tv.key) {
          this.drawTile(tv, x, y, p);
          tv.key = pk;
        }
        // Ready bounce (§3.2) + harvest pop (§3.4)
        let sx = 1;
        let sy = 1;
        if (!rm && p.kind === 'crop' && p.progress >= 1) {
          const b = Math.sin(now / 260 + tv.phase);
          sy = 1 + 0.06 * b;
          sx = 1 - 0.03 * b;
        }
        if (!rm && tv.popUntil > now) {
          const t = 1 - (tv.popUntil - now) / POP_MS; // 0..1
          const squash = Math.sin(t * Math.PI) * 0.18;
          sx *= 1 + squash;
          sy *= 1 - squash * 0.8;
        }
        tv.cropLayer.scale.set(sx, sy);
      }
    }
    this.drawWeeds(now, rm);
    this.publishTutorialAnchor();
    this.drawChannels();
    this.drawOverlay();
    this.drawHands(now, rm);
    this.drawTractor();
    this.drawPlanes(now);
    this.flushHarvestFloater(now);
    if (this.painting?.session.poll(now)) this.repeatHold();
    // floaters
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const fl = this.floaters[i];
      const t = (now - fl.born) / fl.life;
      if (t >= 1) {
        fl.text.destroy();
        this.floaters.splice(i, 1);
        continue;
      }
      if (!rm) fl.text.y += fl.vy;
      fl.text.alpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    }
  }

  // ───────────── §3.6 tutorial ─────────────

  /** Long grass and weeds over the 8 locked tiles; on finish they rustle away (scale up + fade, ~450 ms). */
  private drawWeeds(now: number, rm: boolean): void {
    const s = this.driver.game.state;
    if (this.weedClear) {
      const t = (now - this.weedClear.start) / 450;
      if (rm || t >= 1) {
        this.weedLayer.removeChildren().forEach((c) => c.destroy());
        this.weedClear = null;
        this.weedKey = '';
      } else {
        for (const c of this.weedLayer.children) {
          c.alpha = 1 - t;
          c.scale.set(1 + 0.35 * t);
        }
      }
      return;
    }
    const want = s.tutorialDone ? '' : this.layoutKey;
    if (want === this.weedKey) return;
    this.weedKey = want;
    this.weedLayer.removeChildren().forEach((c) => c.destroy());
    if (!want) return;
    const f = s.field;
    const [cx, cy] = tutorialPlot(s);
    const h = T / 2 - 1.5;
    for (let y = f.minY; y < f.minY + f.size; y++)
      for (let x = f.minX; x < f.minX + f.size; x++) {
        if (x === cx && y === cy) continue;
        const w = new Graphics();
        w.position.set(...this.plotCentreLocal(x, y));
        w.roundRect(-h, -h, h * 2, h * 2, 6).fill(shade(0x3f6b2c, 0.9 + noise(x, y) * 0.2));
        // tufts of long grass
        for (let i = 0; i < 9; i++) {
          const bx = -h + 5 + ((noise(x * 7 + i, y * 3) * (h * 2 - 10)) | 0);
          const by = -h + 10 + ((noise(x * 5, y * 11 + i) * (h * 2 - 12)) | 0);
          const lean = (noise(x + i, y - i) - 0.5) * 8;
          const col = i % 3 === 0 ? 0x88b04b : i % 3 === 1 ? 0x5e8f3a : 0x4d7a30;
          w.moveTo(bx, by).lineTo(bx + lean, by - 9 - noise(i, x + y) * 6).stroke({ width: 2, color: col });
          w.moveTo(bx + 2, by).lineTo(bx + 2 - lean * 0.6, by - 7).stroke({ width: 1.5, color: col });
        }
        this.weedLayer.addChild(w);
      }
  }

  /** Tell the DOM where the tutorial's plot is on screen (only when it moves). */
  private lastAnchor = '';
  private publishTutorialAnchor(): void {
    const s = this.driver.game.state;
    if (s.tutorialDone) {
      if (this.lastAnchor) {
        this.lastAnchor = '';
        tutorialAnchor.value = null;
      }
      return;
    }
    const rect = this.app.canvas.getBoundingClientRect();
    const sc = this.world.scale.x;
    const [lx, ly] = this.plotCentreLocal(...tutorialPlot(s));
    const a = { x: rect.left + this.world.position.x + lx * sc, y: rect.top + this.world.position.y + ly * sc, size: T * sc };
    const k = `${Math.round(a.x)},${Math.round(a.y)},${Math.round(a.size)}`;
    if (k === this.lastAnchor) return;
    this.lastAnchor = k;
    tutorialAnchor.value = a;
  }

  private drawHands(now: number, rm: boolean): void {
    const hands = this.driver.game.state.farmhands;
    while (this.handViews.length < hands.length) {
      const h = hands[this.handViews.length];
      let view: Container;
      if (textures.farmhand) {
        const spr = newSprite();
        showSprite(spr, textures.farmhand, T / 2); // §10.1: about half a tile
        view = spr;
      } else {
        view = this.drawFarmhand();
      }
      this.handLayer.addChild(view);
      this.handViews.push({ g: view, fromX: h.x, fromY: h.y, toX: h.x, toY: h.y, start: 0 });
    }
    while (this.handViews.length > hands.length) this.handViews.pop()!.g.destroy();
    this.positionHands(now, rm);
  }

  private drawFarmhand(): Graphics {
    {
      const g = new Graphics();
      // little farmer: shadow, body, head, straw hat
      g.ellipse(0, 10, 7, 3).fill({ color: 0x000000, alpha: 0.25 });
      g.roundRect(-5, -2, 10, 12, 4).fill(0x3f6fb0);
      g.circle(0, -6, 5).fill(0xf0c8a0);
      g.ellipse(0, -10, 9, 3).fill(0xe8c45a);
      g.rect(-4, -14, 8, 4).fill(0xe8c45a);
      return g;
    }
  }

  private positionHands(now: number, rm: boolean): void {
    const HOP_MS = 250;
    this.handViews.forEach((v, i) => {
      const t = rm ? 1 : Math.min(1, (now - v.start) / HOP_MS);
      const [ax, ay] = this.plotCentreLocal(v.fromX, v.fromY);
      const [bx, by] = this.plotCentreLocal(v.toX, v.toY);
      const hop = rm ? 0 : Math.sin(t * Math.PI) * 12;
      // offset each hand a little so several on one tile stay visible
      const off = ((i % 3) - 1) * 8;
      v.g.position.set(ax + (bx - ax) * t + 12 + off, ay + (by - ay) * t + 8 - hop);
    });
  }

  // ───────────── §4.7 Automation II drawing ─────────────

  /** World-local point under the cursor. */
  private cursorLocal(): [number, number] | null {
    if (!this.cursor) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    const s = this.world.scale.x;
    return [(this.cursor.x - rect.left - this.world.position.x) / s, (this.cursor.y - rect.top - this.world.position.y) / s];
  }

  /** Nearest interior grid line to the cursor for an orientation (absolute coordinate), or null outside the field. */
  private nearestLine(orient: 'h' | 'v'): number | null {
    const p = this.cursorLocal();
    if (!p) return null;
    const f = this.driver.game.state.field;
    const local = orient === 'h' ? p[1] : p[0];
    const min = orient === 'h' ? f.minY : f.minX;
    const line = Math.max(min + 1, Math.min(min + f.size - 1, min + Math.round(local / T)));
    return isInteriorLine(f, orient, line) ? line : null;
  }

  private channelLineFree(orient: 'h' | 'v', line: number): boolean {
    const cs = this.driver.game.state.channels;
    return !cs.some((c, i) => c.orient === orient && c.line === line && i !== this.channelDrag?.index);
  }

  /** Local rectangle of a channel strip on a grid line. */
  private channelRect(orient: 'h' | 'v', line: number, width: number): [number, number, number, number] {
    const f = this.driver.game.state.field;
    const len = f.size * T;
    return orient === 'h' ? [0, (line - f.minY) * T - width / 2, len, width] : [(line - f.minX) * T - width / 2, 0, width, len];
  }

  private drawChannelLine(o: Graphics, orient: 'h' | 'v', line: number, ok: boolean): void {
    const [x, y, w, h] = this.channelRect(orient, line, 10);
    const col = ok ? 0x7cc4ff : 0xff8a7a;
    o.roundRect(x, y, w, h, 4).fill({ color: col, alpha: 0.35 }).stroke({ width: 2, color: col, alpha: 0.9 });
  }

  /** Channels: channel.png segments tiled along the line (rotated for vertical lines), or code-drawn water. */
  private drawChannels(): void {
    const g = this.driver.game;
    const f = g.state.field;
    const k = `${f.minX},${f.minY},${f.size}|${g.state.channels.map((c) => c.orient + c.line).join(',')}`;
    if (k === this.channelKey) return;
    this.channelKey = k;
    for (const ch of this.channelLayer.removeChildren()) ch.destroy();
    const tex = textures.channel;
    for (const c of g.state.channels) {
      if (tex) {
        for (let i = 0; i < f.size; i++) {
          const spr = newSprite();
          showSprite(spr, tex, T);
          spr.height = T / 6;
          if (c.orient === 'h') spr.position.set((i + 0.5) * T, (c.line - f.minY) * T);
          else {
            spr.rotation = Math.PI / 2;
            spr.position.set((c.line - f.minX) * T, (i + 0.5) * T);
          }
          this.channelLayer.addChild(spr);
        }
      } else {
        const gr = new Graphics();
        const [x, y, w, h] = this.channelRect(c.orient, c.line, 7);
        gr.roundRect(x, y, w, h, 3).fill(0x3f8fd2);
        const [x2, y2, w2, h2] = this.channelRect(c.orient, c.line, 2);
        gr.rect(x2, y2, w2, h2).fill({ color: 0xbfe6ff, alpha: 0.7 });
        this.channelLayer.addChild(gr);
      }
    }
  }

  private makeTractor(rows: number): { obj: Container; sprite: boolean } {
    const tex = rows > 1 ? textures.combine ?? textures.tractor : textures.tractor;
    if (tex) {
      const spr = newSprite();
      showSprite(spr, tex, T);
      spr.height = T * rows; // the combine is stretched to cover its rows
      return { obj: spr, sprite: true };
    }
    // Code-drawn tractor facing right (red body, cabin, big rear wheel); a combine gets a tall yellow header.
    const gr = new Graphics();
    const hh = (T * rows) / 2;
    if (rows > 1) {
      gr.roundRect(12, -hh + 4, 8, hh * 2 - 8, 3).fill(0xe8c45a);
      for (let yy = -hh + 8; yy < hh - 6; yy += 6) gr.rect(13, yy, 6, 2).fill(0xb8902e);
    }
    gr.ellipse(0, 12, 16, 4).fill({ color: 0x000000, alpha: 0.25 });
    gr.roundRect(-14, -4, 26, 12, 3).fill(0xc0392b);
    gr.roundRect(-12, -14, 12, 11, 2).fill(0xa93226);
    gr.rect(-10, -12, 8, 6).fill({ color: 0xbfe6ff, alpha: 0.9 });
    gr.circle(-8, 9, 7).fill(0x2b2b2b);
    gr.circle(-8, 9, 3).fill(0x8d8d8f);
    gr.circle(8, 10, 5).fill(0x2b2b2b);
    gr.circle(8, 10, 2).fill(0x8d8d8f);
    gr.rect(6, -12, 2, 8).fill(0x555555); // exhaust
    return { obj: gr, sprite: false };
  }

  /** Tractor moves smoothly along its snake path; it faces its direction of travel. */
  private drawTractor(): void {
    const g = this.driver.game;
    const t = g.state.tractor;
    if (!t) {
      if (this.tractorView) this.tractorView.obj.visible = false;
      return;
    }
    const rows = tractorRows(g);
    if (!this.tractorView || this.tractorView.rows !== rows) {
      this.tractorView?.obj.destroy();
      const made = this.makeTractor(rows);
      this.vehicleLayer.addChild(made.obj);
      this.tractorView = { ...made, rows, facing: 1 };
    }
    const v = this.tractorView;
    v.obj.visible = true;
    const path = tractorPath(g);
    const L = path.length;
    const i = Math.floor(t.pos) % L;
    const frac = t.pos - Math.floor(t.pos);
    const a = path[i];
    const b = path[(i + 1) % L];
    const jump = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) > 1; // looping back to the first row: no slide
    const [ax, ay] = this.plotCentreLocal(a[0], a[1]);
    const [bx, by] = this.plotCentreLocal(b[0], b[1]);
    v.obj.position.set(jump ? ax : ax + (bx - ax) * frac, jump ? ay : ay + (by - ay) * frac);
    if (!jump && b[0] !== a[0]) v.facing = b[0] > a[0] ? 1 : -1;
    v.obj.scale.x = Math.abs(v.obj.scale.x) * v.facing;
  }

  /** Crop-duster: a plane flies up the column it just treated. */
  private drawPlanes(now: number): void {
    const f = this.driver.game.state.field;
    const DUR = 1400;
    for (let i = this.planes.length - 1; i >= 0; i--) {
      const p = this.planes[i];
      const t = (now - p.start) / DUR;
      if (t >= 1) {
        p.obj.destroy();
        this.planes.splice(i, 1);
        continue;
      }
      const [lx] = this.plotCentreLocal(p.x, f.minY);
      p.obj.position.set(lx, (f.size + 1) * T - t * (f.size + 2) * T);
    }
  }

  private spawnPlane(x: number): void {
    let obj: Container;
    if (textures.crop_duster) {
      const spr = newSprite();
      showSprite(spr, textures.crop_duster, T);
      obj = spr;
    } else {
      const gr = new Graphics(); // code-drawn plane facing up
      gr.ellipse(0, 0, 5, 16).fill(0xf2c94c);
      gr.roundRect(-18, -4, 36, 7, 3).fill(0xe2a23b);
      gr.roundRect(-8, 11, 16, 4, 2).fill(0xe2a23b);
      gr.circle(0, -6, 3).fill(0x6fb3e0);
      gr.rect(-1, -18, 2, 3).fill(0x555555);
      obj = gr;
    }
    obj.alpha = 0.95;
    this.vehicleLayer.addChild(obj);
    this.planes.push({ obj, x, start: performance.now() });
  }

  private flushHarvestFloater(now: number): void {
    const ph = this.pendingHarvest;
    if (!ph || now - ph.start < BALANCE.juice.floaterMergeMs) return;
    this.pendingHarvest = null;
    const amt = Math.abs(ph.sum - Math.round(ph.sum)) < 1e-9 ? Math.round(ph.sum).toString() : ph.sum.toFixed(1);
    const icon = textures.icon_potato ? 'icon_potato' : undefined;
    this.float(ph.xs / ph.n, ph.ys / ph.n, icon ? `+${amt}` : `+${amt} 🥔`, 0xfff8e1, ph.n > 1 ? 18 : 16, icon);
  }

  private float(lx: number, ly: number, text: string, color = 0xfff8e1, size = 16, icon?: SpriteName): void {
    if (this.floaters.length > 80) {
      // too many at once (big brushes): drop the oldest
      const old = this.floaters.shift();
      old?.text.destroy();
    }
    const t = new Text({
      text,
      style: { fontFamily: 'Nunito, sans-serif', fontWeight: '800', fontSize: size, fill: color, stroke: { color: 0x3a2412, width: 4 } },
    });
    t.anchor.set(0.5);
    let obj: Container = t;
    const tex = icon ? textures[icon] : undefined;
    if (tex) {
      // §10.1: icon sprite after the number instead of an emoji
      const box = new Container();
      const spr = newSprite();
      showSprite(spr, tex, size * 1.1);
      t.anchor.set(1, 0.5);
      spr.position.set(spr.width / 2 + 2, 0);
      box.addChild(t, spr);
      box.pivot.set((spr.width + 2) / 2 - t.width / 2, 0); // keep the pair centred
      obj = box;
    }
    obj.position.set(lx, ly - 10);
    this.fxLayer.addChild(obj);
    this.floaters.push({ text: obj, born: performance.now(), life: FLOAT_MS, vy: -0.6 });
  }

  private onEvent(e: BusEvent): void {
    const now = performance.now();
    switch (e.type) {
      case 'harvest': {
        const tv = this.tiles.get(key(e.x, e.y));
        if (tv) tv.popUntil = now + POP_MS;
        const [lx, ly] = this.plotCentreLocal(e.x, e.y);
        const ph = (this.pendingHarvest ??= { sum: 0, xs: 0, ys: 0, n: 0, start: now });
        ph.sum += e.amount;
        ph.xs += lx;
        ph.ys += ly;
        ph.n += 1;
        break;
      }
      case 'plant':
      case 'water': {
        const tv = this.tiles.get(key(e.x, e.y));
        if (tv) tv.popUntil = now + POP_MS * 0.6;
        break;
      }
      case 'rock_hit': {
        const tv = this.tiles.get(key(e.x, e.y));
        if (tv) tv.popUntil = now + POP_MS;
        if (e.cleared) {
          const [lx, ly] = this.plotCentreLocal(e.x, e.y);
          this.float(lx, ly, 'Cleared!', 0xe8e8ea, 13);
        }
        break;
      }
      case 'farmhand_act': {
        const v = this.handViews[e.index];
        if (v) {
          // start from wherever it currently is (end of its previous hop)
          v.fromX = v.toX;
          v.fromY = v.toY;
          v.toX = e.x;
          v.toY = e.y;
          v.start = now;
        }
        break;
      }
      case 'tutorial_done':
        if (this.weedLayer.children.length > 0) this.weedClear = { start: now };
        break;
      case 'duster_pass':
        if (!this.reduceMotion) this.spawnPlane(e.x);
        break;
      case 'new_farm':
      case 'loaded':
        for (const v of this.handViews) v.g.destroy();
        this.handViews = [];
        this.channelKey = '';
        break;
      case 'out_of_seed': {
        // §3.4 v0.9: at most once per hold.
        if (this.painting) {
          if (this.painting.seedHintShown) break;
          this.painting.seedHintShown = true;
        }
        if (now - this.lastSeedHint < 900 || !this.cursor) break;
        this.lastSeedHint = now;
        const s = this.world.scale.x;
        const rect = this.app.canvas.getBoundingClientRect();
        const lx = (this.cursor.x - rect.left - this.world.position.x) / s;
        const ly = (this.cursor.y - rect.top - this.world.position.y) / s;
        this.float(lx, ly - 14, 'Out of seed potatoes!', 0xffd2a8, 14);
        break;
      }
    }
  }

  // ───────────── input ─────────────

  private bindInput(): void {
    const el = this.app.canvas;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // A held button whose pointerup never arrives (alt-tab etc.) must not keep farming.
    window.addEventListener('blur', () => this.stopPainting());
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMove(e));
    const end = (e: PointerEvent) => this.onUp(e);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') {
        this.cursor = null;
        hover.value = null;
      }
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (placeMode.value === 'channel' || this.channelDrag) {
          channelOrient.value = channelOrient.value === 'h' ? 'v' : 'h'; // §4.7.2
          return;
        }
        this.zoom = Math.max(0.5, Math.min(3, this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
      },
      { passive: false },
    );
  }

  private onDown(e: PointerEvent): void {
    try {
      this.app.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic / already-released pointers can't be captured */
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.cursor = { x: e.clientX, y: e.clientY };

    if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
      this.mousePan = { id: e.pointerId, x: e.clientX, y: e.clientY, panX: this.pan.x, panY: this.pan.y };
      return;
    }
    if (this.pointers.size >= 2) {
      // second finger: switch from painting to pan/pinch. A two-finger gesture never farms (§3.4 v0.9).
      this.stopPainting();
      this.objectDrag = null;
      this.channelDrag = null;
      this.startGesture();
      return;
    }
    if (e.button !== 0) return;
    const at = this.toPlot(e.clientX, e.clientY);
    const g = this.driver.game;
    // §4.5 / §4.7 placement modes.
    const mode = placeMode.value;
    if (mode) {
      if (mode === 'channel') {
        const orient = channelOrient.value;
        const line = this.nearestLine(orient);
        if (line !== null) this.driver.dispatch((g) => placeChannel(g, orient, line));
        if (channelsInHand(this.driver.game) <= 0) placeMode.value = null;
      } else if (at) {
        if (mode === 'sprinkler') this.driver.dispatch((g) => placeSprinkler(g, at[0], at[1]));
        else this.driver.dispatch((g) => placeScarecrow(g, at[0], at[1]));
        const left = mode === 'sprinkler' ? sprinklersInHand(this.driver.game) : scarecrowsInHand(this.driver.game);
        if (left <= 0) placeMode.value = null;
      } else placeMode.value = null;
      return;
    }
    // Grab a placed sprinkler / scarecrow to move it.
    const kindHere = at ? getPlot(g.state.field, at[0], at[1])?.kind : undefined;
    if (at && (kindHere === 'sprinkler' || kindHere === 'scarecrow')) {
      this.objectDrag = { id: e.pointerId, from: at, kind: kindHere };
      return;
    }
    // Grab a channel when pressing right on its grid line.
    const local = this.cursorLocal();
    if (local) {
      const idx = g.state.channels.findIndex((c) => {
        const [x, y, w, h] = this.channelRect(c.orient, c.line, 10);
        return local[0] >= x && local[0] <= x + w && local[1] >= y && local[1] <= y + h;
      });
      if (idx >= 0) {
        this.channelDrag = { id: e.pointerId, index: idx };
        return;
      }
    }
    // §3.4: the first application fires immediately; with Firm Grip the brush then repeats while held.
    this.stopPainting();
    const session = new HoldSession(holdRepeatInterval(g), performance.now());
    this.painting = { id: e.pointerId, session, last: null, seedHintShown: false };
    if (at) this.paintTo(at);
  }

  /** Each repeat (a new window) applies the brush where the pointer is now, moving or not. */
  private repeatHold(): void {
    const p = this.painting;
    if (!p) return;
    const at = this.cursor ? this.toPlot(this.cursor.x, this.cursor.y) : null;
    if (!at) return;
    p.last = at;
    this.applyCells([at]);
  }

  private stopPainting(): void {
    this.painting = null;
  }

  private applyCells(cells: Array<[number, number]>): void {
    const p = this.painting;
    if (!p) return;
    this.driver.dispatch((g) => {
      for (const [x, y] of cells) applyAuto(g, x, y, p.session.window);
    });
  }

  private onMove(e: PointerEvent): void {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.cursor = { x: e.clientX, y: e.clientY };
    const at = this.toPlot(e.clientX, e.clientY);
    hover.value = at ? { x: at[0], y: at[1], screenX: e.clientX, screenY: e.clientY } : null;

    if (this.mousePan && e.pointerId === this.mousePan.id) {
      this.pan.x = this.mousePan.panX + (e.clientX - this.mousePan.x);
      this.pan.y = this.mousePan.panY + (e.clientY - this.mousePan.y);
      return;
    }
    if (this.gesture) {
      this.updateGesture();
      return;
    }
    if (this.painting && this.painting.id === e.pointerId && at) this.paintTo(at);
  }

  private onUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.mousePan?.id === e.pointerId) this.mousePan = null;
    if (this.painting?.id === e.pointerId) this.stopPainting();
    if (this.objectDrag?.id === e.pointerId) {
      const { from, kind } = this.objectDrag;
      const to = this.toPlot(e.clientX, e.clientY);
      this.objectDrag = null;
      if (to)
        this.driver.dispatch((g) =>
          kind === 'sprinkler' ? moveSprinkler(g, from[0], from[1], to[0], to[1]) : moveScarecrow(g, from[0], from[1], to[0], to[1]),
        );
    }
    if (this.channelDrag?.id === e.pointerId) {
      const { index } = this.channelDrag;
      const c = this.driver.game.state.channels[index];
      const orient = c?.orient ?? 'h';
      const line = this.nearestLine(orient);
      this.channelDrag = null;
      if (c && line !== null) this.driver.dispatch((g) => moveChannel(g, index, orient, line));
    }
    if (this.pointers.size < 2) this.gesture = null;
    if (e.pointerType !== 'mouse') {
      this.cursor = null;
      hover.value = null;
    }
  }

  /** Paint every tile on the line from the last painted tile to `to`, so fast drags don't skip tiles. */
  private paintTo(to: [number, number]): void {
    const p = this.painting;
    if (!p) return;
    const from = p.last ?? to;
    let [x0, y0] = from;
    const [x1, y1] = to;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    const cells: Array<[number, number]> = [];
    for (;;) {
      cells.push([x0, y0]);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
    if (p.last) cells.shift(); // already painted
    p.last = to;
    if (cells.length === 0) return;
    this.applyCells(cells);
  }

  private startGesture(): void {
    const pts = [...this.pointers.values()];
    const [a, b] = pts;
    this.gesture = {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      zoom: this.zoom,
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      panX: this.pan.x,
      panY: this.pan.y,
    };
  }

  private updateGesture(): void {
    const g = this.gesture;
    if (!g || this.pointers.size < 2) return;
    const [a, b] = [...this.pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    this.zoom = Math.max(0.5, Math.min(3, g.zoom * (dist / g.dist)));
    this.pan.x = g.panX + ((a.x + b.x) / 2 - g.cx);
    this.pan.y = g.panY + ((a.y + b.y) / 2 - g.cy);
  }

  /** For the tooltip: the plot under the hover. */
  plotAt(x: number, y: number): Plot | undefined {
    return getPlot(this.driver.game.state.field, x, y);
  }
}
