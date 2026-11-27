// Event bus for side effects: juice, toasts, (later) audio. §11, §12.2 rule 5.
import type { GameEvent } from '../core/types';

/** UI-only events that don't come from the sim. */
export type UiEvent = { type: 'toast'; text: string; kind?: 'info' | 'good' | 'warn' } | { type: 'saved' } | { type: 'loaded' };

export type BusEvent = GameEvent | UiEvent;
type Handler = (e: BusEvent) => void;

export class EventBus {
  private handlers = new Set<Handler>();
  on(h: Handler): () => void {
    this.handlers.add(h);
    return () => this.handlers.delete(h);
  }
  emit(e: BusEvent): void {
    for (const h of this.handlers) {
      try {
        h(e);
      } catch (err) {
        console.error('bus handler failed', err);
      }
    }
  }
}
