// §9 toasts in a corner (unlocks, events, Grandma).
import { useEffect, useState } from 'preact/hooks';
import { driver } from '../game/driver';

interface ToastItem {
  id: number;
  text: string;
  kind: 'info' | 'good' | 'warn';
}

let nextId = 1;
const TOAST_MS = 4000;

export function Toasts() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(
    () =>
      driver.bus.on((e) => {
        if (e.type !== 'toast') return;
        const item: ToastItem = { id: nextId++, text: e.text, kind: e.kind ?? 'info' };
        setItems((xs) => [...xs.slice(-3), item]);
        setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== item.id)), TOAST_MS);
      }),
    [],
  );
  return (
    <div class="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} class={`toast ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
