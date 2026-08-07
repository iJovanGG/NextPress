import { isMultiInstance } from "NextPress/config/runtime";
import { db } from "NextPress/db/client";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";

export const SESSION_INVALIDATE_CHANNEL = "session_invalidate";

// Call only after the session rows are deleted, so every cookie in the outbox is already dead.
// shortcut: own transaction, so a crash before it leaves other instances the entry until the TTL; better-auth owns the logout write, so it cannot join.
export async function recordSessionInvalidation(keys: string[]): Promise<void> {
  if (keys.length === 0 || !isMultiInstance()) return;

  await db.transaction((tx) => recordOutboxEvent(tx, SESSION_INVALIDATE_CHANNEL, keys));
}

// Reaches the cache through its slot, because the cache module imports this one.
export function applySessionInvalidationPayload(payload: unknown): void {
  if (!Array.isArray(payload)) {
    console.warn(`[nextpress] session invalidation payload was not a list: ${JSON.stringify(payload)}`);
    return;
  }

  for (const key of payload) {
    if (typeof key === "string") nextpressCaches.sessions?.delete(key);
  }
}

export function resyncSessions(): void {
  nextpressCaches.sessions?.clear();
}
