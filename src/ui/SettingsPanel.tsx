// §9 Settings: number format, autosave interval, export/import, hard reset (double confirm), reduce motion.
import { useState } from 'preact/hooks';
import { driver } from '../game/driver';
import { fromExportString, toExportString } from '../core/save';
import { updateSettings } from '../core/actions';
import { useGame } from './hooks';

export function SettingsPanel() {
  const g = useGame();
  const st = g.state.settings;
  const [exported, setExported] = useState('');
  const [importText, setImportText] = useState('');
  const [msg, setMsg] = useState('');
  const [resetStep, setResetStep] = useState(0);

  const set = (patch: Partial<typeof st>) => driver.dispatch((g) => updateSettings(g, patch));

  return (
    <div class="settings">
      <section class="card">
        <label class="setting">
          <span>Number format</span>
          <select value={st.numberFormat} onChange={(e) => set({ numberFormat: (e.target as HTMLSelectElement).value as typeof st.numberFormat })}>
            <option value="standard">1.23K, 45.6M…</option>
            <option value="scientific">Scientific (1.23e3)</option>
          </select>
        </label>
        <label class="setting">
          <span>Autosave every</span>
          <select value={st.autosaveSeconds} onChange={(e) => set({ autosaveSeconds: Number((e.target as HTMLSelectElement).value) })}>
            {[5, 10, 30, 60].map((n) => (
              <option key={n} value={n}>
                {n} s
              </option>
            ))}
          </select>
        </label>
        <label class="setting">
          <span>Sound effects</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(st.sfxVolume * 100)}
            disabled={st.sfxMuted}
            onInput={(e) => set({ sfxVolume: Number((e.target as HTMLInputElement).value) / 100 })}
          />
          <span class="small">{Math.round(st.sfxVolume * 100)}%</span>
        </label>
        <label class="setting">
          <span>Mute (M)</span>
          <input type="checkbox" checked={st.sfxMuted} onChange={(e) => set({ sfxMuted: (e.target as HTMLInputElement).checked })} />
        </label>
        <label class="setting">
          <span>Reduce motion</span>
          <input type="checkbox" checked={st.reduceMotion} onChange={(e) => set({ reduceMotion: (e.target as HTMLInputElement).checked })} />
        </label>
        <button onClick={() => (driver.save(), setMsg('Saved.'))}>Save now</button>
      </section>

      <section class="card">
        <h3>Backup</h3>
        <button
          onClick={() => {
            const text = toExportString(driver.game.state);
            setExported(text);
            navigator.clipboard?.writeText(text).then(
              () => setMsg('Save copied to clipboard.'),
              () => setMsg('Copy the text below.'),
            );
          }}
        >
          Export save
        </button>
        {exported && <textarea readOnly rows={3} value={exported} onFocus={(e) => (e.target as HTMLTextAreaElement).select()} />}
        <textarea rows={3} placeholder="Paste a save here to import" value={importText} onInput={(e) => setImportText((e.target as HTMLTextAreaElement).value)} />
        <button
          disabled={!importText.trim()}
          onClick={() => {
            try {
              driver.replaceState(fromExportString(importText));
              setImportText('');
              setMsg('Save imported.');
            } catch (err) {
              setMsg(err instanceof Error ? err.message : 'Import failed.');
            }
          }}
        >
          Import save
        </button>
        {msg && <p class="muted small">{msg}</p>}
      </section>

      <section class="card danger">
        <h3>Hard reset</h3>
        <p class="muted small">Deletes everything, including permanent progress.</p>
        {resetStep === 0 && <button onClick={() => setResetStep(1)}>Hard reset…</button>}
        {resetStep === 1 && (
          <div class="row">
            <button onClick={() => setResetStep(2)}>Yes, reset</button>
            <button onClick={() => setResetStep(0)}>Cancel</button>
          </div>
        )}
        {resetStep === 2 && (
          <div class="row">
            <button
              class="danger-btn"
              onClick={() => {
                driver.hardReset();
                setResetStep(0);
                setMsg('Fresh farm. Good luck!');
              }}
            >
              Really delete everything
            </button>
            <button onClick={() => setResetStep(0)}>Cancel</button>
          </div>
        )}
      </section>
    </div>
  );
}
