// §6 Skill Tree: full-screen radial view with pan/zoom (mouse drag + wheel, touch drag + pinch), fog of war, node card.
import { useEffect, useRef, useState } from 'preact/hooks';
import { driver } from '../game/driver';
import { capstoneRevealing, RINGS, ROOT_ID, SKILL_NODES, type SkillNode } from '../data/skillTree';
import { BALANCE } from '../data/balance';
import { ADJACENT, buyNode, isRunOnly, nodeCost, nodeLevel, nodeStatus, nodeVisibility, revealedRings } from '../core/skills';
import { fmt, useGame } from './hooks';
import { startNewFarm } from '../core/prestige';

const UNIT = 95; // px per ring-radius unit
const NODE_R = 25;
const ROOT_R = 33;

function pos(n: SkillNode): [number, number] {
  const a = (n.position.angle * Math.PI) / 180;
  return [n.position.radius * UNIT * Math.sin(a), -n.position.radius * UNIT * Math.cos(a)];
}

const currencyIcon = (n: SkillNode) => (n.cost.currency === 'coins' ? '🪙' : n.cost.currency === 'goldenSpuds' ? '✨' : n.cost.currency === 'eyes' ? '👁' : '⚪');

/**
 * `between` = between-runs mode after Retire (§5.1a step 4): no close button, a big Start New Farm button instead.
 */
export function SkillTree({ onClose, between = false }: { onClose: () => void; between?: boolean }) {
  const g = useGame();
  const s = g.state;
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [cam, setCam] = useState({ x: 0, y: 0, k: 1 });
  const svgRef = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; camX: number; camY: number; moved: boolean } | null>(null);
  const pinch = useRef<{ dist: number; k: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !between) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, between]);

  const rings = revealedRings(s);
  const maxRevealed = Math.max(...rings);

  // ── pan / zoom ──
  const onPointerDown = (e: PointerEvent) => {
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* synthetic pointers can't be captured */
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: cam.k };
      drag.current = null;
    } else {
      drag.current = { x: e.clientX, y: e.clientY, camX: cam.x, camY: cam.y, moved: false };
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const k = Math.max(0.3, Math.min(2.5, pinch.current.k * ((Math.hypot(a.x - b.x, a.y - b.y) || 1) / pinch.current.dist)));
      setCam((c) => ({ ...c, k }));
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) d.moved = true;
    if (d.moved) setCam((c) => ({ ...c, x: d.camX + dx, y: d.camY + dy }));
  };
  const onPointerUp = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const d = drag.current;
    drag.current = null;
    // A tap/click without dragging selects the node under the pointer (or clears the selection).
    // Hit-test by position because pointer capture retargets events to the <svg>.
    if (d && !d.moved) {
      const hit = (document.elementFromPoint(e.clientX, e.clientY) as Element | null)?.closest('[data-node]');
      setSelected(hit ? hit.getAttribute('data-node') : null);
    }
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const rect = svgRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left - rect.width / 2;
    const my = e.clientY - rect.top - rect.height / 2;
    setCam((c) => {
      const k = Math.max(0.3, Math.min(2.5, c.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      const f = k / c.k;
      // zoom around the cursor
      return { k, x: mx - (mx - c.x) * f, y: my - (my - c.y) * f };
    });
  };
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  // §6.1 v0.4: every node of Rings 0–2 is drawn; unrevealed rings as silhouettes.
  const visible = SKILL_NODES;
  const edges: Array<[SkillNode, SkillNode]> = [];
  for (const n of visible) for (const m of ADJACENT[n.id] ?? []) if (n.id < m) edges.push([n, SKILL_NODES.find((x) => x.id === m)!]);

  // Default camera fits the outermost revealed ring.
  const fitK = (() => {
    if (!size.w) return 1;
    const outer = RINGS.find((r) => r.ring === Math.min(maxRevealed, RINGS.length - 1))!.outer * UNIT + 30;
    return Math.max(0.55, Math.min(1.2, Math.min(size.w, size.h) / 2 / outer));
  })();
  const k = cam.k * fitK;

  const cardId = selected ?? hovered;
  const card = cardId ? SKILL_NODES.find((n) => n.id === cardId) : null;

  return (
    <div class="skilltree">
      <header class="st-head">
        <div class="st-title">{between ? 'Between farms: spend your ✨' : 'Skill Tree'}</div>
        <div class="counter">
          <span class="icon">✨</span>
          <span class="value">{fmt(s.goldenSpuds)}</span>
        </div>
        <div class="spacer" />
        <button onClick={() => setCam({ x: 0, y: 0, k: 1 })} title="Re-centre">
          ⌖
        </button>
        {between ? (
          <button class="primary start-farm" onClick={() => driver.dispatch((g) => startNewFarm(g))}>
            🚜 Start New Farm #{s.lifetime.retirements + 1}
          </button>
        ) : (
          <button onClick={onClose} title="Close (Esc)">
            ✕
          </button>
        )}
      </header>
      {s.lifetime.retirements === 0 && <RetireBanner />}
      <svg
        ref={svgRef}
        class="st-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <g transform={`translate(${size.w / 2 + cam.x} ${size.h / 2 + cam.y}) scale(${k})`}>
          {/* ring bands, outermost first */}
          {[...RINGS].reverse().map((r) => {
            const revealed = rings.has(r.ring);
            return (
              <g key={r.ring}>
                <circle r={r.outer * UNIT} fill={r.color} opacity={revealed ? 0.55 : 0.16} />
                <circle r={r.outer * UNIT} fill="none" stroke={r.color} stroke-width={2} opacity={revealed ? 0 : 0.5} />
                <text class="st-ring-label" y={-r.outer * UNIT + 18} text-anchor="middle">
                  {revealed ? `Ring ${r.ring}: ${r.name}` : `Ring ${r.ring}: ???`}
                </text>
              </g>
            );
          })}
          {edges.map(([a, b]) => {
            const [x1, y1] = pos(a);
            const [x2, y2] = pos(b);
            const lit = nodeLevel(s, a.id) > 0 && nodeLevel(s, b.id) > 0;
            const half = nodeLevel(s, a.id) > 0 || nodeLevel(s, b.id) > 0;
            const dark = !rings.has(a.ring) || !rings.has(b.ring);
            return (
              <line
                key={`${a.id}-${b.id}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                class={`st-edge ${lit ? 'lit' : half ? 'half' : ''} ${dark ? 'dark' : ''}`}
              />
            );
          })}
          {visible.map((n) => {
            const [x, y] = pos(n);
            const vis = nodeVisibility(s, n.id);
            const status = nodeStatus(s, n.id);
            const lvl = nodeLevel(s, n.id);
            const r = n.id === ROOT_ID ? ROOT_R : NODE_R;
            const ringColor = RINGS[Math.min(n.ring, RINGS.length - 1)].node;
            const known = vis !== 'silhouette';
            return (
              <g
                key={n.id}
                transform={`translate(${x} ${y})`}
                class={`st-node ${vis} ${status} ${known && isRunOnly(n) ? 'coin' : ''} ${known && n.capstone ? 'capstone' : ''} ${selected === n.id ? 'selected' : ''}`}
                data-node={n.id}
                onPointerEnter={() => setHovered(n.id)}
                onPointerLeave={() => setHovered((h) => (h === n.id ? null : h))}
              >
                <circle class="st-glow" r={r + 7} />
                <circle class="st-disc" r={r} fill={vis === 'owned' ? ringColor : known ? '#4a3b2c' : '#2a221b'} />
                <text class="st-glyph" dy="0.35em" text-anchor="middle">
                  {!known ? '?' : n.id === ROOT_ID ? '🥔' : vis === 'offpath' ? '🔒' : lvl > 0 ? `${lvl}` : isRunOnly(n) ? '🪙' : '+'}
                </text>
                {known && (
                  <text class="st-label" y={r + 16} text-anchor="middle">
                    {n.name}
                  </text>
                )}
                {known && n.maxLevel > 1 && (
                  <text class="st-level" y={r + 30} text-anchor="middle">
                    {lvl}/{n.maxLevel}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {card && <NodeCard node={card} pinned={selected === card.id} onBuy={() => driver.dispatch((g) => buyNode(g, card.id))} onClose={() => setSelected(null)} />}
    </div>
  );
}

function NodeCard({ node, pinned, onBuy, onClose }: { node: SkillNode; pinned: boolean; onBuy: () => void; onClose: () => void }) {
  const g = useGame();
  const s = g.state;
  const vis = nodeVisibility(s, node.id);
  const status = nodeStatus(s, node.id);
  const lvl = nodeLevel(s, node.id);
  if (vis === 'silhouette') {
    const cap = capstoneRevealing(node.ring);
    return (
      <div class="st-card">
        <b>???</b>
        <div class="muted small">{cap ? `Own ${cap.name} to reveal.` : 'Not yet revealed.'}</div>
      </div>
    );
  }
  const cost = lvl < node.maxLevel ? nodeCost(node, lvl) : null;
  return (
    <div class="st-card">
      <div class="st-card-head">
        <b>{node.name}</b>
        <span class="muted">
          {node.id === ROOT_ID ? 'Owned' : isRunOnly(node) && lvl > 0 ? 'Owned this run' : `${lvl}/${node.maxLevel}`}
        </span>
        {pinned && (
          <button class="st-card-x" onClick={onClose}>
            ✕
          </button>
        )}
      </div>
      <i class="muted small">{node.flavor}</i>
      <div>
        {node.effectText}
        {node.inert && <i class="muted small"> (coming in a later update)</i>}
      </div>
      {isRunOnly(node) && <div class="small coin-note">🪙 Lasts for this run only</div>}
      {node.id !== ROOT_ID && (
        <div class="row">
          {cost ? (
            <button class="primary" disabled={status !== 'buyable'} onClick={onBuy}>
              Buy · {fmt(cost)} {currencyIcon(node)}
            </button>
          ) : (
            <b>MAX</b>
          )}
          {vis === 'offpath' && cost && <span class="muted small">🔒 Needs a connected skill first</span>}
        </div>
      )}
    </div>
  );
}

/** §6.1: before the first Retire, explain where Golden Spuds come from, with progress towards 10K run coins. */
function RetireBanner() {
  const g = useGame();
  const goal = BALANCE.prestige.retireMinRunCoins;
  const earned = g.state.run.coinsEarned;
  const pct = Math.min(1, earned.div(goal).toNumber());
  return (
    <div class="st-hint">
      <div>Earn ✨ Golden Spuds by Retiring (unlocks at {fmt(goal)} coins earned this run)</div>
      <div class="st-progress">
        <div class="st-progress-fill" style={{ width: `${pct * 100}%` }} />
      </div>
      <div class="small">
        {fmt(earned.min(goal))} / {fmt(goal)} 🪙
      </div>
    </div>
  );
}
