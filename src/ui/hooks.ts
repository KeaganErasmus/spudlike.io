import { driver } from '../game/driver';
import { formatNum } from '../core/format';
import type { NumLike } from '../core/num';

/** Subscribe the calling component to state changes and return the current Game. */
export function useGame() {
  void driver.revision.value; // reading the signal subscribes the component
  return driver.game;
}

/** Format using the player's number format setting. */
export function fmt(v: NumLike): string {
  return formatNum(v, driver.game.state.settings.numberFormat);
}
