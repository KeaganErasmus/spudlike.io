// Top-level error boundary: a render crash shows a visible recovery screen instead of a blank page.
import { Component, type ComponentChildren } from 'preact';
import { driver } from '../game/driver';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ComponentChildren }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error): void {
    console.error('Spudlike crashed while rendering', error);
    // Stop autosaving a possibly broken state over the good save.
    driver.stop();
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div class="crash">
        <div class="crash-card">
          <h1>🥔 Something went wrong</h1>
          <p>The game hit an error and stopped. Your save hasn't been deleted.</p>
          <pre>{String(error.stack || error.message || error)}</pre>
          <div class="row">
            <button class="primary" onClick={() => location.reload()}>
              Reload
            </button>
            <button
              onClick={() => {
                driver.recoverFromCrash();
                location.reload();
              }}
              title="Keeps the current save under a spudlike-corrupt-… key"
            >
              Load backup save
            </button>
            <button
              onClick={() => {
                const text = localStorage.getItem('spudlike.save') ?? '';
                navigator.clipboard?.writeText(text);
              }}
            >
              Copy save data
            </button>
          </div>
        </div>
      </div>
    );
  }
}
