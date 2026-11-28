import { render } from 'preact';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './styles.css';
import { App } from './ui/App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { driver } from './game/driver';
import { Sfx } from './game/audio';

render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
  document.getElementById('app')!,
);
driver.start();
export const sfx = new Sfx(driver);
sfx.start();

if (import.meta.env.DEV) {
  // Handy in the console while balancing.
  (window as unknown as { spud: unknown; sfx: unknown }).spud = driver;
  (window as unknown as { sfx: unknown }).sfx = sfx;
}
