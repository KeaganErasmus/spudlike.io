import { describe, expect, it } from 'vitest';
import { createGame, newGameState } from '../src/core/game';
import { HoldSession, holdRepeatInterval } from '../src/core/hold';
import { buyNode, nodeStatus } from '../src/core/skills';
import { applyAuto } from '../src/core/actions';
import { num } from '../src/core/num';

describe('Firm Grip gates hold-to-farm (§3.4 / §6.3 v1.0)', () => {
  it('no repeat without the node', () => {
    const g = createGame(newGameState(1));
    expect(holdRepeatInterval(g)).toBeNull();
    const s = new HoldSession(holdRepeatInterval(g), 0);
    expect(s.poll(10_000)).toBe(false);
    // one window for the whole press: each plot acts once
    for (const k in g.state.field.plots) g.state.field.plots[k] = { kind: 'soil', fertile: false, lastVariety: null };
    expect(applyAuto(g, 0, 0, s.window)).toBe(1);
    expect(applyAuto(g, 0, 0, s.window)).toBe(0);
  });

  it('repeats every 1000 / 500 / 250 ms by level', () => {
    const g = createGame(newGameState(1));
    g.state.goldenSpuds = num(100);
    expect(nodeStatus(g.state, 'firm_grip')).toBe('buyable'); // root-adjacent leaf
    for (const want of [1000, 500, 250]) {
      expect(buyNode(g, 'firm_grip')).toBe(true);
      expect(holdRepeatInterval(g)).toBe(want);
      const s = new HoldSession(holdRepeatInterval(g), 0);
      const w0 = s.window;
      expect(s.poll(want - 1)).toBe(false);
      expect(s.poll(want)).toBe(true);
      expect(s.window).not.toBe(w0); // new window
      expect(s.poll(want + 1)).toBe(false);
      expect(s.poll(2 * want)).toBe(true);
    }
    expect(g.state.goldenSpuds.toNumber()).toBe(100 - 2 - 4 - 8);
  });
});
