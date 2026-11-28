// Skill Tree rules (§6.1): ownership, path-based availability, costs, buying, fog of war.
import { ROOT_ID, SKILL_NODES, type SkillNode } from '../data/skillTree';
import { refreshStats, type Game } from './game';
import { num, type Num } from './num';
import type { FeatureId, GameState } from './types';

export const NODE_BY_ID: Record<string, SkillNode> = Object.fromEntries(SKILL_NODES.map((n) => [n.id, n]));

/** Undirected adjacency built from both sides of every connection. */
export const ADJACENT: Record<string, string[]> = (() => {
  const adj: Record<string, Set<string>> = {};
  for (const n of SKILL_NODES) adj[n.id] ??= new Set();
  for (const n of SKILL_NODES) {
    for (const c of n.connections) {
      if (!NODE_BY_ID[c]) continue;
      adj[n.id].add(c);
      (adj[c] ??= new Set()).add(n.id);
    }
  }
  return Object.fromEntries(Object.entries(adj).map(([k, v]) => [k, [...v]]));
})();

export const isRunOnly = (n: SkillNode): boolean => n.cost.currency === 'coins';

export function nodeLevel(state: GameState, id: string): number {
  if (id === ROOT_ID) return 1;
  const n = NODE_BY_ID[id];
  if (!n) return 0;
  return (isRunOnly(n) ? state.run.coinNodes[id] : state.skills[id]) ?? 0;
}

export const isOwned = (state: GameState, id: string): boolean => nodeLevel(state, id) > 0;

/** Rings revealed so far: Ring 0 always; later rings by their previous capstone. */
export function revealedRings(state: GameState): Set<number> {
  const rings = new Set<number>([0]);
  for (const n of SKILL_NODES) if (n.revealsRing !== undefined && isOwned(state, n.id)) rings.add(n.revealsRing);
  return rings;
}

/** §6.1 path rule: buyable once at least one connected node is owned. */
export function isConnectedToOwned(state: GameState, id: string): boolean {
  return (ADJACENT[id] ?? []).some((nb) => isOwned(state, nb));
}

/**
 * §6.1 visibility (GDD v0.4):
 * - owned: bought (or the root).
 * - frontier: in a revealed ring and connected to an owned node, so buyable if affordable.
 * - offpath: in a revealed ring but not connected yet. Full info is shown, drawn dimmed with a lock.
 * - silhouette: in an unrevealed ring. No text, just "Own <capstone> to reveal".
 */
export type NodeVisibility = 'owned' | 'frontier' | 'offpath' | 'silhouette';

export function nodeVisibility(state: GameState, id: string): NodeVisibility {
  const n = NODE_BY_ID[id];
  if (isOwned(state, id)) return 'owned';
  if (!n || !revealedRings(state).has(n.ring)) return 'silhouette';
  return isConnectedToOwned(state, id) ? 'frontier' : 'offpath';
}

export function nodeCost(n: SkillNode, level: number): Num {
  return num(n.cost.growth).pow(level).mul(n.cost.base).ceil();
}

function balanceOf(state: GameState, n: SkillNode): Num | null {
  switch (n.cost.currency) {
    case 'goldenSpuds':
      return state.goldenSpuds;
    case 'coins':
      return state.coins;
    default:
      return null; // Eyes / Starch arrive with Layers 2–3
  }
}

export type NodeStatus = 'maxed' | 'locked' | 'unaffordable' | 'buyable';

export function nodeStatus(state: GameState, id: string): NodeStatus {
  const n = NODE_BY_ID[id];
  const lvl = nodeLevel(state, id);
  if (lvl >= n.maxLevel) return 'maxed';
  const vis = nodeVisibility(state, id);
  if (vis !== 'owned' && vis !== 'frontier') return 'locked';
  const bal = balanceOf(state, n);
  if (!bal) return 'locked';
  return bal.gte(nodeCost(n, lvl)) ? 'buyable' : 'unaffordable';
}

export function buyNode(g: Game, id: string): boolean {
  const s = g.state;
  if (nodeStatus(s, id) !== 'buyable') return false;
  const n = NODE_BY_ID[id];
  const lvl = nodeLevel(s, id);
  const cost = nodeCost(n, lvl);
  if (n.cost.currency === 'goldenSpuds') s.goldenSpuds = s.goldenSpuds.sub(cost);
  else if (n.cost.currency === 'coins') s.coins = s.coins.sub(cost);
  if (isRunOnly(n)) s.run.coinNodes[id] = lvl + 1;
  else s.skills[id] = lvl + 1;
  refreshStats(g);
  g.events.push({ type: 'skill_bought', id, level: lvl + 1 });
  if (n.revealsRing !== undefined && lvl === 0) g.events.push({ type: 'unlock', what: `ring${n.revealsRing}` });
  return true;
}

/** Feature flags from owned `unlock` effects. */
export function unlockedFeatures(state: GameState): Set<FeatureId> {
  const out = new Set<FeatureId>();
  for (const n of SKILL_NODES) {
    if (!isOwned(state, n.id)) continue;
    for (const e of n.effects) if (e.kind === 'unlock') out.add(e.feature);
  }
  return out;
}

/** (node, level) pairs for every owned node, for the stat system. */
export function ownedNodeLevels(state: GameState): Array<{ node: SkillNode; level: number }> {
  const out: Array<{ node: SkillNode; level: number }> = [];
  for (const n of SKILL_NODES) {
    const level = nodeLevel(state, n.id);
    if (level > 0) out.push({ node: n, level });
  }
  return out;
}
