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

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const [debugOpen, setDebugOpen] = useState(false);
  useHotkeys(() => setDebugOpen((v) => !v));

  useEffect(() => {
    if (!host.current) return;
    const view = new FieldView(driver, host.current);
    view.init().catch((err) => console.error('Field renderer failed to start', err));
  }, []);

  return (
    <div class="app">
      <TopBar />
      <div class="main">
        <div class="field-host" ref={host} />
        <SidePanel />
      </div>
      <ToolBar />
      <Toasts />
      <PlotTooltip />
      {import.meta.env.DEV && debugOpen && <DebugPanel onClose={() => setDebugOpen(false)} />}
    </div>
  );
}
