// Pixi field renderer + pointer input. Reads state and draws; input goes through driver.dispatch (§12.2 rule 4).
import { Application, Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { loadSprites, textures, type SpriteName } from './sprites';
// Lets Pixi run under the strict production CSP (no eval).
import 'pixi.js/unsafe-eval';
import { BALANCE } from '../data/balance';
import { VARIETIES } from '../data/varieties';
import { applyAction, applyAuto, autoActionFor, brushLevelFor, largestBrushLevel } from '../core/actions';
import { brushRect, getPlot, key } from '../core/field';
import { HoldSession, holdRepeatInterval } from '../core/hold';
import type { Plot, Tool } from '../core/types';
import type { Driver } from '../game/driver';
import type { BusEvent } from '../game/bus';
import { hover, osReduceMotion, placingSprinkler } from '../game/uiState';
import { moveSprinkler, placeSprinkler, sprinklersInHand } from '../core/automation';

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
    tool: Tool;
    session: HoldSession;
    last: [number, number] | null;
    seedHintShown: boolean;
  } | null = null;
  /** §3.4 v0.9: harvest floaters within floaterMergeMs merge into one "+N 🥔". */
  private pendingHarvest: { sum: number; xs: number; ys: number; n: number; start: number } | null = null;
  /** Dragging a placed sprinkler to a new plot (§4.5). */
  private sprinklerDrag: { id: number; from: [number, number] } | null = null;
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
    this.world.addChild(this.tileLayer, this.overlay, this.handLayer, this.fxLayer);
    this.app.stage.addChild(this.world);
    this.bindInput();
    this.driver.bus.on((e) => this.onEvent(e));
    this.app.ticker.add(() => this.frame());
    loadSprites()
      .then(() => {
        for (const tv of this.tiles.values()) tv.key = ''; // force redraw with sprites
        for (const v of this.handViews) v.g.destroy();
        this.handViews = [];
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
  private drawCoverage(x: number, y: number, ok: boolean): void {
    const g = this.driver.game;
    const f = g.state.field;
    const r = Math.floor(g.stats.sprinklerRadius);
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
    // Sprinkler placement / move / hover shows the area it waters.
    const here = getPlot(g.state.field, at[0], at[1]);
    if (placingSprinkler.value || this.sprinklerDrag) {
      this.drawCoverage(at[0], at[1], here?.kind === 'soil');
      return;
    }
    if (!this.painting && here?.kind === 'sprinkler') {
      this.drawCoverage(at[0], at[1], true);
      return;
    }
    const tool = g.state.tool;
    const level = tool === 'auto' ? largestBrushLevel(g) : brushLevelFor(g, tool);
    if (tool === 'auto' && level === 0 && !autoActionFor(here)) {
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
    this.drawOverlay();
    this.drawHands(now, rm);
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
      case 'new_farm':
      case 'loaded':
        for (const v of this.handViews) v.g.destroy();
        this.handViews = [];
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
      this.sprinklerDrag = null;
      this.startGesture();
      return;
    }
    if (e.button !== 0) return;
    const at = this.toPlot(e.clientX, e.clientY);
    const g = this.driver.game;
    // §4.5 sprinklers: placement mode, or grab a placed sprinkler to move it.
    if (placingSprinkler.value) {
      if (at) {
        this.driver.dispatch((g) => placeSprinkler(g, at[0], at[1]));
        if (sprinklersInHand(this.driver.game) <= 0) placingSprinkler.value = false;
      } else placingSprinkler.value = false;
      return;
    }
    if (at && getPlot(g.state.field, at[0], at[1])?.kind === 'sprinkler') {
      this.sprinklerDrag = { id: e.pointerId, from: at };
      return;
    }
    // §3.4: the first application fires immediately; with Firm Grip the brush then repeats while held.
    this.stopPainting();
    const session = new HoldSession(holdRepeatInterval(g), performance.now());
    this.painting = { id: e.pointerId, tool: g.state.tool, session, last: null, seedHintShown: false };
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
      for (const [x, y] of cells) {
        if (p.tool === 'auto') applyAuto(g, x, y, p.session.window);
        else applyAction(g, p.tool, x, y, p.session.window);
      }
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
    if (this.sprinklerDrag?.id === e.pointerId) {
      const from = this.sprinklerDrag.from;
      const to = this.toPlot(e.clientX, e.clientY);
      this.sprinklerDrag = null;
      if (to) this.driver.dispatch((g) => moveSprinkler(g, from[0], from[1], to[0], to[1]));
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
