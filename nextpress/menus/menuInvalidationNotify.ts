import type { DbExecutor } from "NextPress/db/client";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";
import { purgeAllMenus, purgeMenus } from "./menuCache";

export const MENU_INVALIDATE_CHANNEL = "menu_invalidate";

// Call in the transaction of the write, then purgeMenus after the commit: a
// purge before it lets a request cache the old items again.
export async function recordMenuInvalidation(tx: DbExecutor, menuNames: string[]): Promise<void> {
  if (menuNames.length === 0) return;

  await recordOutboxEvent(tx, MENU_INVALIDATE_CHANNEL, menuNames);
}

export function applyMenuInvalidationPayload(payload: unknown): void {
  if (!Array.isArray(payload)) {
    console.warn(`[nextpress] menu invalidation payload was not a list: ${JSON.stringify(payload)}`);
    return;
  }

  purgeMenus(payload.filter((name): name is string => typeof name === "string"));
}

export function resyncMenus(): void {
  purgeAllMenus();
}
