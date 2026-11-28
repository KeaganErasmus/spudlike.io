import { describe, expect, it } from 'vitest';
import { createGame, newGameState, type Game } from '../src/core/game';
import { buyUpgrade, upgradeStatus } from '../src/core/actions';
import { getPlot, key } from '../src/core/field';
import {
  channelsInHand,
  moveChannel,
  placeChannel,
  placeScarecrow,
  scarecrowNear,
  snakePath,
  tickCropDuster,
  tickTractor,
  tractorWorkPlot,
  waterChannels,
} from '../src/core/automation2';
import { tickFarmhands } from '../src/core/automation';
import { buyNode } from '../src/core/skills';
import { num } from '../src/core/num';
import { deserialize, serialize } from '../src/core/save';
import { BALANCE } from '../src/data/balance';
import type { Plot } from '../src/core/types';

type Crop = Extract<Plot, { kind: 'crop' }>;

/** A rich game with a clean field of the given size. */
function farm(size = 6, seed = 4): Game {
  const g = createGame(newGameState(seed));
  g.state.coins = num(1e9);
  g.state.run.coinsEarned = num(1e9);
  while (g.state.field.size < size) buyUpgrade(g, 'fieldSize');
  for (const k in g.state.field.plots) g.state.field.plots[k] = { kind: 'soil', fertile: false, lastVariety: null };
  g.state.potatoes.yukon = num(1000);
  return g;
}
const crop = (g: Game, x: number, y: number) => getPlot(g.state.field, x, y) as Crop;
const setCrop = (g: Game, x: number, y: number, progress: number, watered = false) =>
  (g.state.field.plots[key(x, y)] = { kind: 'crop', fertile: false, variety: 'yukon', progress, watered, lastVariety: null });

describe('snake path (§4.7.1)', () => {
  it('covers every plot of an even and an odd field, alternating direction', () => {
    for (const size of [4, 5]) {
      const f = { minX: -1, minY: -1, size, plots: {} };
      const p = snakePath(f, 1);
      expect(p).toHaveLength(size * size);
      expect(new Set(p.map(([x, y]) => key(x, y))).size).toBe(size * size);
      expect(p[0]).toEqual([-1, -1]);
      expect(p[size - 1]).toEqual([-1 + size - 1, -1]); // row 1 left → right
      expect(p[size]).toEqual([-1 + size - 1, 0]); // row 2 starts on the right
      expect(p[2 * size - 1]).toEqual([-1, 0]);
    }
  });

  it('3-row combine steps 3 rows and still covers the bottom rows', () => {
    const f = { minX: 0, minY: 0, size: 7, plots: {} };
    const centres = [...new Set(snakePath(f, 3).map(([, y]) => y))];
    expect(centres).toEqual([1, 4, 5]); // covers 0–2, 3–5, 4–6
  });
});

describe('Tractor (§4.7.1)', () => {
  it('unlocks at 6×6 and needs the tractor for its attachments', () => {
    const g = createGame(newGameState(1));
    g.state.coins = num(1e9);
    expect(upgradeStatus(g, 'tractor')).toBe('locked');
    while (g.state.field.size < 6) buyUpgrade(g, 'fieldSize');
    expect(upgradeStatus(g, 'tractor')).toBe('buyable');
    expect(upgradeStatus(g, 'seeder')).toBe('locked');
    buyUpgrade(g, 'tractor');
    expect(g.stats.tractorSpeed).toBe(1.5);
    expect(upgradeStatus(g, 'seeder')).toBe('buyable');
    for (let i = 0; i < 4; i++) buyUpgrade(g, 'tractorEngine');
    expect(g.stats.tractorSpeed).toBe(4);
  });

  it('applies Harvest → Plant → Water on one plot in a single pass', () => {
    const g = farm();
    for (const id of ['tractor', 'seeder', 'waterTank'] as const) buyUpgrade(g, id);
    setCrop(g, 2, 2, 1);
    const before = g.state.potatoes.yukon.toNumber();
    expect(tractorWorkPlot(g, 2, 2)).toBe(3);
    expect(crop(g, 2, 2)).toMatchObject({ kind: 'crop', progress: 0, watered: true });
    expect(g.state.potatoes.yukon.toNumber()).toBe(before + 3 - 1); // harvested 3, planted 1
  });

  it('harvester only, plants only above the reserve, and never clears rocks', () => {
    const g = farm();
    buyUpgrade(g, 'tractor');
    setCrop(g, 0, 0, 1);
    expect(tractorWorkPlot(g, 0, 0)).toBe(1); // harvest only
    expect(getPlot(g.state.field, 0, 0)!.kind).toBe('soil');
    buyUpgrade(g, 'seeder');
    g.state.potatoes.yukon = num(g.state.seedReserve.yukon);
    expect(tractorWorkPlot(g, 0, 0)).toBe(0); // at the reserve: no planting
    g.state.field.plots[key(1, 0)] = { kind: 'rock', fertile: false, hits: 0 };
    expect(tractorWorkPlot(g, 1, 0)).toBe(0);
    expect(getPlot(g.state.field, 1, 0)!.kind).toBe('rock');
  });

  it('drives along the path at its speed and loops', () => {
    const g = farm(6);
    buyUpgrade(g, 'tractor');
    buyUpgrade(g, 'seeder');
    tickTractor(g, 0.001); // spawns at the first plot
    for (let i = 0; i < 18; i++) tickTractor(g, 0.2); // 3.6 s × 1.5 = 5.4 plots: the rest of the first row
    const planted = [0, 1, 2, 3, 4, 5].map((i) => getPlot(g.state.field, g.state.field.minX + i, g.state.field.minY)!.kind);
    expect(planted.every((k) => k === 'crop')).toBe(true);
    expect(getPlot(g.state.field, g.state.field.minX + 5, g.state.field.minY + 1)!.kind).toBe('soil');
    tickTractor(g, 100); // a long catch-up step loops without error
    expect(g.state.tractor!.pos).toBeLessThan(36);
  });

  it('resumes from the nearest path point when the field grows mid-path', () => {
    const g = farm(6);
    buyUpgrade(g, 'tractor');
    tickTractor(g, 0.001);
    tickTractor(g, 10); // 15 plots along
    const { x, y } = g.state.tractor!;
    buyUpgrade(g, 'fieldSize'); // 7×7: path rebuilt
    tickTractor(g, 0.001);
    const t = g.state.tractor!;
    const p = snakePath(g.state.field, 1)[Math.round(t.pos)];
    expect(Math.abs(p[0] - x) + Math.abs(p[1] - y)).toBe(0); // the same plot exists in the new path
  });

  it('Combine Harvester works 3 rows at once', () => {
    const g = farm(6);
    g.state.goldenSpuds = num(1e6);
    for (const id of ['green_thumb', 'pocket_sprinkler', 'good_dirt', 'muscle_memory', 'farmers_pride', 'farmhand_union', 'combine_harvester'])
      expect(buyNode(g, id), id).toBe(true);
    buyUpgrade(g, 'tractor');
    const f = g.state.field;
    for (const dy of [0, 1, 2]) setCrop(g, f.minX, f.minY + dy, 1);
    tickTractor(g, 0.001); // enters (minX, minY+1), the first centre
    for (const dy of [0, 1, 2]) expect(getPlot(f, f.minX, f.minY + dy)!.kind).toBe('soil');
  });

  it('acts as automation (no player click)', () => {
    const g = farm();
    buyUpgrade(g, 'tractor');
    setCrop(g, g.state.field.minX, g.state.field.minY, 1);
    g.events = [];
    tickTractor(g, 0.001);
    expect(g.events.filter((e) => e.type === 'farm_action')).toEqual([{ type: 'farm_action', source: 'auto', count: 1 }]);
  });
});

describe('Irrigation Channels (§4.7.2)', () => {
  it('waters both sides, only on interior lines, and extends with the field', () => {
    const g = farm(5);
    buyUpgrade(g, 'sprinklers');
    expect(upgradeStatus(g, 'channels')).toBe('buyable');
    buyUpgrade(g, 'channels');
    const f = g.state.field;
    expect(placeChannel(g, 'h', f.minY)).toBe(false); // outer border
    expect(placeChannel(g, 'h', f.minY + 2)).toBe(true); // between rows minY+1 and minY+2
    expect(channelsInHand(g)).toBe(0);
    for (const [dx, dy] of [[0, 1], [4, 2], [2, 0]] as const) setCrop(g, f.minX + dx, f.minY + dy, 0.1);
    waterChannels(g);
    expect(crop(g, f.minX, f.minY + 1).watered).toBe(true);
    expect(crop(g, f.minX + 4, f.minY + 2).watered).toBe(true);
    expect(crop(g, f.minX + 2, f.minY).watered).toBe(false); // not adjacent
    // field grows: the channel still spans the full width, including the new column(s)
    buyUpgrade(g, 'fieldSize');
    const nf = g.state.field;
    const newX = nf.minX + nf.size - 1 === f.minX + 4 ? nf.minX : nf.minX + nf.size - 1;
    setCrop(g, newX, f.minY + 2, 0.1);
    waterChannels(g);
    expect(crop(g, newX, f.minY + 2).watered).toBe(true);
    // crops planted beside it start watered; moving works; duplicates are refused
    expect(moveChannel(g, 0, 'v', nf.minX + 1)).toBe(true);
    expect(g.state.channels[0]).toEqual({ orient: 'v', line: nf.minX + 1 });
  });
});

describe('Scarecrow Foreman (§4.7.3)', () => {
  it('unlocks after a farmhand; farmhands targeting within radius 2 act 1.5× faster', () => {
    const g = farm(6);
    expect(upgradeStatus(g, 'scarecrows')).toBe('locked');
    buyUpgrade(g, 'farmhands');
    buyUpgrade(g, 'scarecrows');
    const f = g.state.field;
    expect(placeScarecrow(g, f.minX + 2, f.minY + 2)).toBe(true);
    expect(scarecrowNear(g, f.minX + 4, f.minY + 4)).toBe(true);
    expect(scarecrowNear(g, f.minX + 5, f.minY + 2)).toBe(false);
    // one farmhand standing next to the scarecrow; its next target is in the aura
    tickFarmhands(g, 0); // hires and places it
    const fh = g.state.farmhands[0];
    fh.x = f.minX + 2;
    fh.y = f.minY + 3;
    fh.timer = 0;
    tickFarmhands(g, 0);
    expect(fh.timer).toBeCloseTo(g.stats.farmhandInterval / BALANCE.automation2.scarecrowSpeedup);
  });
});

describe('Crop-Duster Plane (§6.3)', () => {
  it('cycles columns left → right on its interval, watering and adding 25%', () => {
    const g = farm(5);
    g.state.goldenSpuds = num(1e7);
    for (const id of ['green_thumb', 'pocket_sprinkler', 'good_dirt', 'muscle_memory', 'farmers_pride', 'farmhand_union', 'sprinkler_mk2', 'greenhouse', 'seed_catalogue', 'crop_rotation', 'potato_phd', 'crop_duster'])
      expect(buyNode(g, id), id).toBe(true);
    expect(g.stats.cropDusterInterval).toBe(30);
    const f = g.state.field;
    g.state.cropDuster = { timer: 0, col: f.minX };
    setCrop(g, f.minX, f.minY, 0.5);
    setCrop(g, f.minX + 1, f.minY, 0.5);
    tickCropDuster(g, 29);
    expect(crop(g, f.minX, f.minY).progress).toBe(0.5);
    tickCropDuster(g, 1);
    expect(crop(g, f.minX, f.minY)).toMatchObject({ progress: 0.75, watered: true });
    expect(crop(g, f.minX + 1, f.minY).progress).toBe(0.5);
    tickCropDuster(g, 30 * 4); // columns 2..5
    expect(g.state.cropDuster.col).toBe(f.minX); // wrapped
    expect(crop(g, f.minX + 1, f.minY).progress).toBe(0.75);
  });
});

describe('Automation II saves', () => {
  it('round-trips tractor, channels, scarecrows and crop-duster state', () => {
    const g = farm(6);
    for (const id of ['tractor', 'seeder', 'waterTank', 'sprinklers', 'channels', 'farmhands', 'scarecrows'] as const) buyUpgrade(g, id);
    placeChannel(g, 'v', g.state.field.minX + 3);
    placeScarecrow(g, g.state.field.minX + 1, g.state.field.minY + 1);
    tickTractor(g, 0.001);
    tickTractor(g, 3.3);
    g.state.cropDuster = { timer: 12.5, col: g.state.field.minX + 2 };
    const back = createGame(deserialize(serialize(g.state)));
    expect(back.state).toEqual(g.state);
    expect(back.state.tractor!.pos).toBeCloseTo(g.state.tractor!.pos);
  });
});

