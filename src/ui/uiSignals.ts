// Transient UI state (not saved).
import { signal } from '@preact/signals';

export const retireDialogOpen = signal(false);
/** Retirement party screen (§5.1a step 3). Shown after a Retire this session; a reload skips it. */
export const partyOpen = signal(false);
