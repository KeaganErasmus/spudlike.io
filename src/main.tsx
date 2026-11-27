import { render } from 'preact';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './styles.css';
import { App } from './ui/App';
import { driver } from './game/driver';

render(<App />, document.getElementById('app')!);
driver.start();

if (import.meta.env.DEV) {
  // Handy in the console while balancing.
  (window as unknown as { spud: unknown }).spud = driver;
}
