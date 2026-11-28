// §10.1: icon_*.png replaces the 🥔 🪙 ✨ emoji when the file exists; otherwise the emoji stays.
import { iconUrl, type IconName } from '../render/sprites';

const EMOJI: Record<IconName, string> = { potato: '🥔', coin: '🪙', golden_spud: '✨' };

export function Icon({ name }: { name: IconName }) {
  const url = iconUrl(name);
  if (!url) return <>{EMOJI[name]}</>;
  return <img class="icon-img" src={url} alt={EMOJI[name]} draggable={false} />;
}
