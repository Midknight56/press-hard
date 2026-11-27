import type { HandoverRecord } from 'core';
import type { Store } from '../store.js';

/** The part of the page the saved record goes into. */
export interface SavedTarget {
  useSaved(record: HandoverRecord): void;
  showSavedMissing(): void;
}

const SAVED_HASH = /^#saved=([0-9a-f]{64})$/;

/** The saved seal in an address hash like `#saved=<64 hex>`, or null. */
export function savedSealFromHash(hash: string): string | null {
  return SAVED_HASH.exec(hash)?.[1] ?? null;
}

/** Reads the saved record from the store and gives it to the page. A record that is gone, or a store that fails, shows the missing line. */
export async function loadSaved(page: SavedTarget, store: Pick<Store, 'getSealed'>, seal: string): Promise<void> {
  const record = await store.getSealed(seal).catch((): null => null);
  if (record === null) page.showSavedMissing();
  else page.useSaved(record);
}
