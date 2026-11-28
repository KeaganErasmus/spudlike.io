// DOM UI (Preact). Reads state through the driver and dispatches actions; never mutates state directly.
import { useEffect, useRef, useState } from 'preact/hooks';
import { driver } from '../game/driver';
import { FieldView } from '../render/fieldView';
import { TopBar } from './TopBar';
import { SidePanel } from './SidePanel';
import { ToolBar } from './ToolBar';
import { Toasts } from './Toasts';
import { PlotTooltip } from './PlotTooltip';
import { DebugPanel } from './DebugPanel';
import { useHotkeys } from './hotkeys';
import { RetireDialog, RetirementParty } from './RetireScreens';
import { SkillTree } from './SkillTree';
import { partyOpen } from './uiSignals';
import { useGame } from './hooks';
import { TutorialGuide } from './Tutorial';
import { osReduceMotion } from '../game/uiState';
import { TUTORIAL_STEPS } from '../core/tutorial';

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const g = useGame();
  const [debugOpen, setDebugOpen] = useState(false);
  useHotkeys(() => setDebugOpen((v) => !v));

  useEffect(() => {
    if (!host.current) return;
    const view = new FieldView(driver, host.current);
    view.init().catch((err) => console.error('Field renderer failed to start', err));
    // §5.1a step 3: the party screen follows a Retire made this session.
    return driver.bus.on((e) => {
      if (e.type === 'retire') partyOpen.value = true;
    });
  }, []);

  const s = g.state;
  const rm = osReduceMotion.value || s.settings.reduceMotion;
  // §3.6: in the Market / Upgrades steps the field is dimmed; only the panel target takes input.
  const dimField = !s.tutorialDone && s.tutorialStep >= TUTORIAL_STEPS.sell;
  return (
    <div class={`app ${s.tutorialDone ? '' : 'tutorial'} ${dimField ? 'tut-dim-field' : ''} ${rm ? 'reduce-motion' : ''}`}>
      <TopBar />
      <div class="main">
        <div class="field-host" ref={host} />
        <SidePanel />
      </div>
      <ToolBar />
      <Toasts />
      <PlotTooltip />
      <TutorialGuide />
      <RetireDialog />
      {g.state.phase === 'betweenRuns' && !partyOpen.value && <SkillTree between onClose={() => {}} />}
      <RetirementParty onContinue={() => {}} />
      {import.meta.env.DEV && debugOpen && <DebugPanel onClose={() => setDebugOpen(false)} />}
    </div>
  );
}
