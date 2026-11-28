// Hover tooltip for a plot (§3.2: growing crops show time left).
import { hover } from '../game/uiState';
import { VARIETIES } from '../data/varieties';
import { getPlot } from '../core/field';
import { harvestYield } from '../core/actions';
import { useGame } from './hooks';

export function PlotTooltip() {
  const g = useGame();
  const h = hover.value;
  if (!h || !g.state.tutorialDone) return null; // §3.6: no tooltips during the tutorial
  const p = getPlot(g.state.field, h.x, h.y);
  if (!p) return null;

  let title = '';
  let line = '';
  if (p.kind === 'soil') {
    title = 'Soil';
    line = 'Ready for planting';
  } else if (p.kind === 'rock') {
    title = 'Rock';
    const left = Math.max(1, g.stats.rockHitsToClear - p.hits);
    line = `${left} more hit${left === 1 ? '' : 's'} to clear`;
  } else if (p.kind === 'sprinkler') {
    title = 'Sprinkler';
    line = 'Waters crops planted around it';
  } else if (p.kind === 'scarecrow') {
    title = 'Scarecrow Foreman';
    line = 'Farmhands work 50% faster within 2 plots';
  } else {
    const v = VARIETIES[p.variety];
    title = v.name;
    if (p.progress >= 1) line = `Ready! +${+harvestYield(g, p).toFixed(1)} 🥔`;
    else {
      const growTime = g.stats.growTime * v.growTimeMult;
      const speed = p.watered ? 1 : g.stats.dryGrowthMultiplier;
      const secs = ((1 - p.progress) * growTime) / speed;
      line = `${p.watered ? 'Watered' : 'Dry (slow)'} · ${Math.ceil(secs)} s left`;
    }
  }

  return (
    <div class="plot-tip" style={{ left: `${h.screenX + 16}px`, top: `${h.screenY + 16}px` }}>
      <b>{title}</b>
      {p.fertile && <span class="fertile"> · Fertile (+50%)</span>}
      <div>{line}</div>
    </div>
  );
}
