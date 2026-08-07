import type { DbExecutor } from "NextPress/db/client";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";

export const SITE_OPTIONS_INVALIDATE_CHANNEL = "site_options_invalidate";

// Call in the transaction of the write. The writer clears its own cache after the commit.
export async function recordSiteOptionsInvalidation(tx: DbExecutor, keys: string[]): Promise<void> {
  if (keys.length === 0) return;

  await recordOutboxEvent(tx, SITE_OPTIONS_INVALIDATE_CHANNEL, keys);
}

// Reaches the cache through its slot, because the cache module imports this one.
export function applySiteOptionsInvalidationPayload(payload: unknown): void {
  if (!Array.isArray(payload)) {
    console.warn(`[nextpress] site options invalidation payload was not a list: ${JSON.stringify(payload)}`);
    return;
  }

  for (const key of payload) {
    if (typeof key === "string") nextpressCaches.siteOptions?.delete(key);
  }
}

export function resyncSiteOptions(): void {
  nextpressCaches.siteOptions?.clear();
}
