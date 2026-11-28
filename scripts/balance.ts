// §12.4 headless balance bot. Run with `npm run balance` (options: --seeds 10 --runs 3 --maxMinutes 180).
// Drives the pure core (no DOM, no rendering) with a human-ish manual player and reports pacing milestones.
import { writeFileSync } from 'node:fs';
import { BALANCE } from '../src/data/balance';
import { UPGRADES } from '../src/data/upgrades';
import { SKILL_NODES } from '../src/data/skillTree';
import { createGame, drainEvents, newGameState, type Game } from '../src/core/game';
import { applyAuto, autoActionFor, brushLevelFor, buyUpgrade, sell, setSeedReserve, upgradeCost, upgradeStatus } from '../src/core/actions';
import { brushRect, brushSide, channelWaters, key } from '../src/core/field';
import { coveredBySprinkler, placeSprinkler, sprinklersInHand } from '../src/core/automation';
import { channelsInHand, placeChannel, placeScarecrow, scarecrowNear, scarecrowsInHand } from '../src/core/automation2';
import { holdRepeatInterval } from '../src/core/hold';
import { retire, retirePreview, startNewFarm } from '../src/core/prestige';
import { ADJACENT, buyNode, NODE_BY_ID, nodeCost, nodeLevel, nodeStatus } from '../src/core/skills';
import { tick } from '../src/core/tick';
import type { Plot } from '../src/core/types';

// ───────────── options ─────────────
const arg = (name: string, dflt: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : dflt;
};
const SEEDS = arg('seeds', 10);
const RUNS = arg('runs', 3);
const MAX_MINUTES = arg('maxMinutes', 180);
/** §12.4 player model (v0.9): holds the Auto tool; 4 applications per second (holdRepeatMs = 250). */
/** §12.4 v1.0: clicks 3 Auto applications per second; with Firm Grip, max(3, hold repeats per second). */
const CLICKS_PER_SEC = 3;
const applicationsPerSec = (g: Game): number => {
  const ms = holdRepeatInterval(g);
  return Math.max(CLICKS_PER_SEC, ms ? 1000 / ms : 0);
};
/** The bot moves the cursor to a new spot at most this often (seconds). */
const MOVE_EVERY = 1;
/** Retire once GS/min has dropped this far below its peak. */
const PEAK_DROP = 0.97;
/** …and has stayed there this many seconds (filters out noise right after Retire becomes available). */
const PEAK_SUSTAIN_SECONDS = 60;
/** Scenario B: retire at a fixed time (the middle of the §13 "worth taking at ~20–30 min" window). */
const FIXED_RETIRE_MINUTES = arg('fixedRetire', 25);

/** null = retire at peak GS/min (§12.4); a number = retire at that many minutes (or when first available after it). */
type RetirePolicy = number | null;

// ───────────── player model ─────────────

function plots(g: Game): Array<[number, number, Plot]> {
  const f = g.state.field;
  const out: Array<[number, number, Plot]> = [];
  for (let y = f.minY; y < f.minY + f.size; y++) for (let x = f.minX; x < f.minX + f.size; x++) out.push([x, y, f.plots[key(x, y)]]);
  return out;
}

/** Where the bot holds the cursor: the centre covering the most Auto work (per-action prefix sums, O(plots)). */
function bestAutoCentre(g: Game): [number, number] | null {
  const f = g.state.field;
  const n = f.size;
  const canPlant = g.state.potatoes.yukon.gte(1);
  const actions = (['harvest', 'water', 'plant'] as const).filter((a) => a !== 'plant' || canPlant);
  // prefix[a][(y+1)*(n+1)+(x+1)] = matching plots in [0..x]×[0..y] (field-relative)
  const prefix = actions.map((action) => {
    const P = new Int32Array((n + 1) * (n + 1));
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const hit = autoActionFor(f.plots[key(f.minX + x, f.minY + y)]) === action ? 1 : 0;
        P[(y + 1) * (n + 1) + (x + 1)] = hit + P[y * (n + 1) + (x + 1)] + P[(y + 1) * (n + 1) + x] - P[y * (n + 1) + x];
      }
    return { action, P, level: brushLevelFor(g, action) };
  });
  let best: { x: number; y: number; n: number } | null = null;
  for (let cy = f.minY; cy < f.minY + n; cy++)
    for (let cx = f.minX; cx < f.minX + n; cx++) {
      let work = 0;
      for (const { P, level } of prefix) {
        const r = brushRect(f, level, cx, cy);
        const x0 = r.x0 - f.minX, y0 = r.y0 - f.minY, x1 = r.x1 - f.minX + 1, y1 = r.y1 - f.minY + 1;
        work += P[y1 * (n + 1) + x1] - P[y0 * (n + 1) + x1] - P[y1 * (n + 1) + x0] + P[y0 * (n + 1) + x0];
      }
      if (work > 0 && (!best || work > best.n)) best = { x: cx, y: cy, n: work };
    }
  return best ? [best.x, best.y] : null;
}

/** Clicking (or holding, with Firm Grip) Auto: moves to the best spot at most once per MOVE_EVERY seconds. */
const cursor = { at: null as [number, number] | null, movedAt: -Infinity };
function playerAction(g: Game, t: number): void {
  const stale = !cursor.at || t - cursor.movedAt >= MOVE_EVERY;
  if (stale) {
    const c = bestAutoCentre(g);
    if (c) {
      cursor.at = c;
      cursor.movedAt = t;
    }
  }
  if (cursor.at) applyAuto(g, cursor.at[0], cursor.at[1], new Set()); // each repeat is a new window
}

/** Value heuristic on top of "cheapest affordable": skip brush upgrades that are already bigger than the field. */
function upgradeUseful(g: Game, id: string): boolean {
  const brush: Record<string, number> = { wateringCan: g.stats.waterBrush, seedBag: g.stats.plantBrush, hoe: g.stats.harvestBrush };
  if (id in brush) {
    const side = brushSide(brush[id]);
    if (side === null || side >= g.state.field.size) return false;
  }
  return true;
}

function buyUpgrades(g: Game, t: number, m: Milestones): void {
  for (;;) {
    let best: { id: (typeof UPGRADES)[number]['id']; cost: number } | null = null;
    for (const u of UPGRADES) {
      if (upgradeStatus(g, u.id) !== 'buyable' || !upgradeUseful(g, u.id)) continue;
      const cost = upgradeCost(u.id, g.state.upgrades[u.id]).toNumber();
      if (!best || cost < best.cost) best = { id: u.id, cost };
    }
    if (!best) return;
    buyUpgrade(g, best.id);
    m.firstUpgrade ??= t;
    if (best.id === 'sprinklers') m.firstSprinkler ??= t;
    if (best.id === 'farmhands') m.firstFarmhand ??= t;
  }
}

/** Place sprinklers on the soil plot that newly covers the most growable plots. */
function placeSprinklers(g: Game): void {
  while (sprinklersInHand(g) > 0) {
    const r = Math.floor(g.stats.sprinklerRadius);
    const covered = new Set<string>();
    for (const [x, y, p] of plots(g)) {
      if (p.kind !== 'sprinkler') continue;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) covered.add(key(x + dx, y + dy));
    }
    let best: { x: number; y: number; n: number } | null = null;
    for (const [x, y, p] of plots(g)) {
      if (p.kind !== 'soil') continue;
      let n = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const q = g.state.field.plots[key(x + dx, y + dy)];
          if ((dx || dy) && q && (q.kind === 'soil' || q.kind === 'crop') && !covered.has(key(x + dx, y + dy))) n++;
        }
      if (!best || n > best.n) best = { x, y, n };
    }
    if (!best || best.n === 0 || !placeSprinkler(g, best.x, best.y)) return;
  }
}

/** §4.7.2: place each channel on the interior grid line that newly waters the most crop/soil plots. */
function placeChannels(g: Game): void {
  const f = g.state.field;
  while (channelsInHand(g) > 0) {
    let best: { orient: 'h' | 'v'; line: number; n: number } | null = null;
    for (const orient of ['h', 'v'] as const) {
      const min = orient === 'h' ? f.minY : f.minX;
      for (let line = min + 1; line < min + f.size; line++) {
        if (g.state.channels.some((c) => c.orient === orient && c.line === line)) continue;
        let n = 0;
        for (const side of [line - 1, line])
          for (let i = 0; i < f.size; i++) {
            const x = orient === 'h' ? f.minX + i : side;
            const y = orient === 'h' ? side : f.minY + i;
            const p = f.plots[key(x, y)];
            if ((p?.kind === 'soil' || p?.kind === 'crop') && !channelWaters(g.state.channels, x, y) && !coveredBySprinkler(g, x, y)) n++;
          }
        if (!best || n > best.n) best = { orient, line, n };
      }
    }
    if (!best || best.n === 0 || !placeChannel(g, best.orient, best.line)) return;
  }
}

/** Recent farmhand targets: counts of farmhand_act per plot, decayed each second (half-life ≈ 35 s). */
const farmhandHeat = new Map<string, number>();
const HEAT_DECAY = 0.98;
function recordFarmhandTargets(g: Game): void {
  for (const e of drainEvents(g)) if (e.type === 'farmhand_act') farmhandHeat.set(key(e.x, e.y), (farmhandHeat.get(key(e.x, e.y)) ?? 0) + 1);
}

/** §4.7.3: place each scarecrow on the soil plot whose 5×5 aura holds the most recent farmhand targets not already in an aura. */
function placeScarecrows(g: Game): void {
  const r = BALANCE.automation2.scarecrowRadius;
  while (scarecrowsInHand(g) > 0) {
    let best: { x: number; y: number; n: number } | null = null;
    for (const [x, y, p] of plots(g)) {
      if (p.kind !== 'soil') continue;
      let n = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const h = farmhandHeat.get(key(x + dx, y + dy));
          if (h && !scarecrowNear(g, x + dx, y + dy)) n += h;
        }
      if (!best || n > best.n) best = { x, y, n };
    }
    if (!best || best.n === 0 || !placeScarecrow(g, best.x, best.y)) return;
  }
}

/** An inert node is still worth buying when it's the gateway to an active node the bot doesn't own yet (GDD v0.8). */
function isUsefulGateway(g: Game, id: string): boolean {
  return (ADJACENT[id] ?? []).some((nb) => {
    const n = NODE_BY_ID[nb];
    return n && !n.inert && n.cost.currency === 'goldenSpuds' && nodeLevel(g.state, nb) === 0;
  });
}

/** Between runs: greedily buy the cheapest active (non-inert) Golden Spud node, or an inert gateway to one (§12.4, v0.8). */
function spendGoldenSpuds(g: Game): string[] {
  const bought: string[] = [];
  for (;;) {
    let best: { id: string; cost: number } | null = null;
    for (const n of SKILL_NODES) {
      if (n.cost.currency !== 'goldenSpuds' || nodeStatus(g.state, n.id) !== 'buyable') continue;
      if (n.inert && !isUsefulGateway(g, n.id)) continue;
      const lvl = (g.state.skills[n.id] ?? 0) as number;
      const cost = nodeCost(n, lvl).toNumber();
      if (!best || cost < best.cost) best = { id: n.id, cost };
    }
    if (!best) return bought;
    buyNode(g, best.id);
    bought.push(best.id);
  }
}

// ───────────── simulation ─────────────

interface Milestones {
  firstUpgrade?: number;
  field5?: number;
  firstSprinkler?: number;
  firstFarmhand?: number;
  retireAvailable?: number;
  retiredAt?: number;
  gs?: number;
  /** True when the run hit --maxMinutes before GS/min peaked. */
  capped?: boolean;
}

function simulateRun(g: Game, policy: RetirePolicy): Milestones {
  const m: Milestones = {};
  cursor.at = null;
  cursor.movedAt = -Infinity;
  farmhandHeat.clear();
  drainEvents(g);
  let t = 0;
  let peak = 0;
  let sinceEconomy = 1;
  const DT = 1 / applicationsPerSec(g); // Firm Grip is bought between runs, so the rate is fixed within a run
  const maxSteps = Math.ceil(MAX_MINUTES * 60 / DT);
  let peaked = false;
  let belowSince: number | null = null;
  for (let step = 0; step < maxSteps; step++) {
    playerAction(g, t);
    tick(g, DT);
    recordFarmhandTargets(g);
    t += DT;
    sinceEconomy += DT;
    if (sinceEconomy >= 1) {
      sinceEconomy = 0;
      // Keep enough seed potatoes to replant the whole field; sell the rest (a human would raise the slider).
      setSeedReserve(g, 'yukon', Math.max(BALANCE.market.defaultSeedReserve, g.state.field.size ** 2));
      sell(g, 'yukon', 'all');
      buyUpgrades(g, t, m);
      placeSprinklers(g);
      placeChannels(g);
      placeScarecrows(g);
      for (const [k, h] of farmhandHeat) farmhandHeat.set(k, h * HEAT_DECAY);
      if (g.state.field.size >= 5) m.field5 ??= t;
      const p = retirePreview(g);
      if (p.available) {
        m.retireAvailable ??= t;
        if (policy !== null) {
          if (t >= policy * 60) {
            peaked = true;
            break;
          }
          continue;
        }
        // Use the smooth (unfloored) gain from the v0.8 all-time formula: the floored ✨ is a step function
        // whose per-minute value dips right after every step and would trigger a premature retire.
        // Exclude the carried fraction: it isn't earned this run and would inflate the rate in the first seconds.
        const gsPerMin = (p.raw - g.state.gsFraction) / (t / 60);
        if (gsPerMin > peak) {
          peak = gsPerMin;
          belowSince = null;
        } else if (gsPerMin < peak * PEAK_DROP) {
          belowSince ??= t;
          if (t - belowSince >= PEAK_SUSTAIN_SECONDS) {
            peaked = true;
            break;
          }
        } else belowSince = null;
      }
    }
  }
  if (m.retireAvailable !== undefined) {
    const gs = retire(g).toNumber();
    m.retiredAt = t;
    m.gs = gs;
    m.capped = !peaked;
  }
  return m;
}

// ───────────── report ─────────────

const COLS: Array<[keyof Milestones, string]> = [
  ['firstUpgrade', 'First upgrade'],
  ['field5', 'Field 5×5'],
  ['firstSprinkler', 'First Sprinkler'],
  ['firstFarmhand', 'First Farmhand'],
  ['retireAvailable', `Retire available (≥ ${BALANCE.prestige.retireMinRunCoins / 1000}K run coins and ≥ 1 ✨)`],
  ['retiredAt', 'Retired (peak GS/min)'],
  ['gs', 'GS earned'],
];

const fmtTime = (s: number | undefined): string => {
  if (s === undefined) return '—';
  const total = Math.round(s);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return m > 0 ? `${m}m ${String(sec).padStart(2, '0')}s` : `${sec}s`;
};

function stats(xs: number[]): { med: number; min: number; max: number } | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const med = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { med, min: s[0], max: s[s.length - 1] };
}

function runScenario(policy: RetirePolicy): { byRun: Milestones[][]; skillLog: string[][] } {
  const byRun: Milestones[][] = Array.from({ length: RUNS }, () => []);
  const skillLog: string[][] = Array.from({ length: RUNS }, () => []);
  for (let seed = 1; seed <= SEEDS; seed++) {
    const g = createGame(newGameState(seed * 7919));
    for (let run = 0; run < RUNS; run++) {
      const m = simulateRun(g, policy);
      byRun[run].push(m);
      if (g.state.phase === 'betweenRuns') {
        const bought = spendGoldenSpuds(g);
        if (seed === 1) skillLog[run] = bought;
        startNewFarm(g);
      } else break; // never reached Retire within maxMinutes
    }
  }
  return { byRun, skillLog };
}

function renderScenario(lines: string[], title: string, policy: RetirePolicy): void {
  const { byRun, skillLog } = runScenario(policy);
  lines.push('');
  lines.push(`# ${title}`);
  for (let run = 0; run < RUNS; run++) {
    const ms = byRun[run];
    if (ms.length === 0) continue;
    lines.push('');
    lines.push(`## Run ${run + 1} (${ms.length} seeds)`);
    lines.push('');
    lines.push('| Milestone | Median | Min | Max | Reached |');
    lines.push('|---|---|---|---|---|');
    for (const [k, label] of COLS) {
      const xs = ms.map((m) => m[k]).filter((x): x is number => typeof x === 'number');
      const st = stats(xs);
      const f = k === 'gs' ? (x: number) => String(Math.round(x)) : fmtTime;
      const name = k === 'retiredAt' ? (policy === null ? 'Retired (peak ✨/min)' : `Retired (at ${policy} min)`) : label;
      lines.push(`| ${name} | ${st ? f(st.med) : '—'} | ${st ? f(st.min) : '—'} | ${st ? f(st.max) : '—'} | ${xs.length}/${ms.length} |`);
    }
    if (policy === null) {
      const micro = ms.filter((m) => m.retiredAt !== undefined && m.retiredAt < 5 * 60).length;
      lines.push('', micro ? `⚠ ${micro}/${ms.length} runs retired before 5 min (micro-runs).` : 'No micro-runs (every retire ≥ 5 min).');
    }
    if (run > 0) {
      const prev = byRun[run - 1];
      let up = 0;
      let pairs = 0;
      ms.forEach((m, i) => {
        if (m.gs !== undefined && prev[i]?.gs !== undefined) {
          pairs++;
          if (m.gs > prev[i].gs!) up++;
        }
      });
      if (pairs) lines.push(`✨ higher than the previous run in ${up}/${pairs} seeds.`);
    }
    const capped = ms.filter((m) => m.capped).length;
    if (capped) lines.push('', `⚠ ${capped}/${ms.length} runs hit the ${MAX_MINUTES}-minute cap before GS/min peaked, so their retire time is the cap.`);
    if (skillLog[run]?.length) lines.push('', `Seed 1 bought after run ${run + 1}: ${skillLog[run].join(', ')}`);
  }
}

function main(): void {
  const started = Date.now();
  const lines: string[] = [];
  lines.push('# Spudlike balance report');
  lines.push('');
  lines.push(
    `Generated by \`npm run balance\` on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. ` +
      `${SEEDS} seeds × ${RUNS} runs, max ${MAX_MINUTES} min per run.`,
  );
  lines.push('');
  lines.push('**Player model (§12.4):**');
  lines.push(
    `- Uses the Auto tool (§3.4 v1.0): ${CLICKS_PER_SEC} applications per second by clicking, or max(${CLICKS_PER_SEC}, hold rate) once it owns Firm Grip. ` +
      `Each plot gets its own next action (Harvest/Rock > Water > Plant) within that action's brush. ` +
      `It moves the cursor at most once per ${MOVE_EVERY} s, to the spot covering the most work.`,
  );
  lines.push('- Once a second it sells everything above the Seed Reserve. The bot raises the reserve to one seed per plot so it can always replant.');
  lines.push('- Buys the cheapest affordable upgrade, skipping brush upgrades already as big as the field.');
  lines.push('- Places sprinklers on the soil plot that newly covers the most plots.');
  lines.push('- Places irrigation channels on the interior grid line that newly waters the most plots (not already watered by a sprinkler or channel).');
  lines.push('- Places scarecrows on the soil plot whose 5×5 aura holds the most recent farmhand targets (decayed counts, half-life ≈ 35 s) outside existing auras.');
  lines.push('- The tractor, combine and crop-duster need no placement: it just buys them.');
  lines.push('- Between runs, greedily buys the cheapest non-inert ✨ node, or an inert node that is the gateway to an unowned active node (e.g. Almanac Reader → Bigger Barn).');
  lines.push('');
  lines.push(
    '**Bot-equivalent targets (§13, v0.8):** first upgrade ~30 s · Field 5×5 ~3.5 min · Retire available ~10 min · ' +
      'Scenario A run-1 retire ~15–25 min · no Scenario A retire before ~5 min · ✨ per run increasing.',
  );
  lines.push('');
  lines.push(
    `**Scenario A** retires once this run's ✨/min (smooth, unfloored v0.8 gain, excluding the carried fraction) has stayed below ` +
      `${PEAK_DROP * 100}% of its peak for ${PEAK_SUSTAIN_SECONDS} s, as §12.4 specifies.`,
  );
  lines.push(`**Scenario B** retires at ${FIXED_RETIRE_MINUTES} min instead, so runs 2–3 start from a realistic first-run haul.`);
  renderScenario(lines, 'Scenario A: retire at peak ✨/min', null);
  renderScenario(lines, `Scenario B: retire at ${FIXED_RETIRE_MINUTES} min`, FIXED_RETIRE_MINUTES);
  lines.push('');
  lines.push(`_Simulated in ${((Date.now() - started) / 1000).toFixed(1)} s._`);
  const report = lines.join('\n') + '\n';
  writeFileSync('balance-report.md', report);
  console.log(report);
  console.log('Wrote balance-report.md');
}

main();
