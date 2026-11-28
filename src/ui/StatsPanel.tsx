// §9 Stats tab: this run and lifetime.
import { formatDuration, formatRate } from '../core/format';
import { fmt, useGame } from './hooks';

function Rows({ items }: { items: Array<[string, string]> }) {
  return (
    <table class="stats-table">
      <tbody>
        {items.map(([k, v]) => (
          <tr key={k}>
            <td>{k}</td>
            <td>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function StatsPanel() {
  const g = useGame();
  const s = g.state;
  const nf = s.settings.numberFormat;
  return (
    <div class="stats">
      <section class="card">
        <h3>This run: Farm #{s.lifetime.retirements + 1}</h3>
        <Rows
          items={[
            ['Time farming', formatDuration(s.run.timePlayed)],
            ['Potatoes harvested', `${fmt(s.run.potatoesHarvested)} 🥔`],
            ['Coins earned', `${fmt(s.run.coinsEarned)} 🪙`],
            ['Best potatoes/sec', formatRate(s.run.bestPotatoesPerSec, nf)],
            ['Best coins/sec', formatRate(s.run.bestCoinsPerSec, nf)],
            ['Run seed', String(s.runSeed)],
          ]}
        />
      </section>
      <section class="card">
        <h3>Lifetime</h3>
        <Rows
          items={[
            ['Time played', formatDuration(s.lifetime.timePlayed)],
            ['Retirements', String(s.lifetime.retirements)],
            ['Potatoes harvested', `${fmt(s.lifetime.potatoesHarvested)} 🥔`],
            ['Coins earned', `${fmt(s.lifetime.coinsEarned)} 🪙`],
            ['Best potatoes/sec', formatRate(s.lifetime.bestPotatoesPerSec, nf)],
            ['Best coins/sec', formatRate(s.lifetime.bestCoinsPerSec, nf)],
            ['Golden Spuds', `${fmt(s.goldenSpuds)} ✨`],
          ]}
        />
      </section>
    </div>
  );
}
