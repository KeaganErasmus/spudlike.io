import { useState } from 'preact/hooks';
import { MarketPanel } from './MarketPanel';
import { UpgradesPanel } from './UpgradesPanel';
import { SettingsPanel } from './SettingsPanel';
import { SkillTree } from './SkillTree';
import { StatsPanel } from './StatsPanel';
import { TutorialMarket, TutorialUpgrades } from './Tutorial';
import { TUTORIAL_STEPS } from '../core/tutorial';
import { useGame } from './hooks';

type Tab = 'market' | 'upgrades' | 'skills' | 'stats' | 'settings';

const TABS: Array<{ id: Tab; label: string; soon?: string }> = [
  { id: 'market', label: 'Market' },
  { id: 'upgrades', label: 'Upgrades' },
  { id: 'skills', label: 'Skills' },
  { id: 'stats', label: 'Stats' },
  { id: 'settings', label: '⚙' },
];

export function SidePanel() {
  const g = useGame();
  const [tab, setTab] = useState<Tab>('market');
  const [treeOpen, setTreeOpen] = useState(false);
  const current = TABS.find((t) => t.id === tab)!;
  // §3.6: hidden during the tutorial's field steps; step 5 shows only Market, step 6 only Upgrades.
  if (!g.state.tutorialDone) {
    const step = g.state.tutorialStep;
    if (step !== TUTORIAL_STEPS.sell && step !== TUTORIAL_STEPS.upgrade) return null;
    const only = step === TUTORIAL_STEPS.sell ? TABS[0] : TABS[1];
    return (
      <aside class="side tutorial-side">
        <nav class="tabs">
          <button class="tab active">{only.label}</button>
        </nav>
        <div class="panel">{step === TUTORIAL_STEPS.sell ? <TutorialMarket /> : <TutorialUpgrades />}</div>
      </aside>
    );
  }
  return (
    <aside class="side">
      <nav class="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            class={`tab ${tab === t.id ? 'active' : ''} ${t.soon ? 'soon' : ''}`}
            onClick={() => (t.id === 'skills' ? setTreeOpen(true) : setTab(t.id))}
            title={t.id === 'settings' ? 'Settings' : t.label}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div class="panel">
        {tab === 'market' && <MarketPanel />}
        {tab === 'upgrades' && <UpgradesPanel />}
        {tab === 'settings' && <SettingsPanel />}
        {tab === 'stats' && <StatsPanel />}
        {current.soon && <p class="muted center">{current.soon}</p>}
      </div>
      {treeOpen && <SkillTree onClose={() => setTreeOpen(false)} />}
    </aside>
  );
}
