// §10.1 user-drawn sprites. Every PNG in Assets/sprites/ is bundled by Vite (nothing hard-coded); anything
// missing falls back to the code-drawn Graphics for that item only, so art can be replaced one file at a time.
import { Texture } from 'pixi.js';
import { BALANCE } from '../data/balance';

export type SpriteName =
  | 'soil'
  | 'soil_dry'
  | 'soil_wet'
  | 'fertile'
  | 'crop_0_seed'
  | 'crop_1_sprout'
  | 'crop_2_leafy'
  | 'crop_3_ready'
  | 'potato_peek'
  | 'rock'
  | 'rock_hit1'
  | 'rock_hit2'
  | 'sprinkler'
  | 'farmhand'
  | 'scarecrow'
  | 'tractor'
  | 'combine'
  | 'channel'
  | 'crop_duster'
  | 'icon_potato'
  | 'icon_coin'
  | 'icon_golden_spud';

// Small files are inlined as data: URLs, bigger ones become hashed asset URLs. Both work under a subpath and in Electron.
const found = import.meta.glob('/Assets/sprites/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** URL of each sprite that exists, by name (file name without .png). */
export const SPRITE_URLS: Partial<Record<SpriteName, string>> = Object.fromEntries(
  Object.entries(found).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.png'.length), url]),
);

export type IconName = 'potato' | 'coin' | 'golden_spud';
export const iconUrl = (name: IconName): string | undefined => SPRITE_URLS[`icon_${name}` as SpriteName];

/** Loaded textures; empty until loadSprites() resolves. */
export const textures: Partial<Record<SpriteName, Texture>> = {};

/**
 * Load through a plain <img>: it works for inlined data: URLs, http(s) on Pages, and file:// in Electron
 * (where fetch-based loaders fail).
 */
async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

export async function loadSprites(): Promise<void> {
  const entries = Object.entries(SPRITE_URLS) as Array<[SpriteName, string]>;
  let loaded = 0;
  await Promise.all(
    entries.map(async ([name, url]) => {
      try {
        const tex = Texture.from(await loadImage(url));
        // §10.1: pixel art scales with nearest-neighbour; smooth art with linear filtering.
        tex.source.scaleMode = BALANCE.art.pixelArt ? 'nearest' : 'linear';
        textures[name] = tex;
        loaded++;
      } catch (err) {
        console.warn(`Sprite ${name}.png failed to load; using the built-in drawing`, err);
      }
    }),
  );
  if (entries.length) console.info(`[sprites] ${loaded}/${entries.length} custom sprite(s) loaded from Assets/sprites`);
}
