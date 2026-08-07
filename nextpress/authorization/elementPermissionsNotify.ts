import type { DbExecutor } from "NextPress/db/client";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";
import { loadElementPermissions } from "./elementPermissions";

export const ELEMENT_PERMISSIONS_CHANNEL = "page_element_permissions_invalidate";

// The payload is empty: a receiver reads the whole table.
export async function recordElementPermissionsInvalidation(tx: DbExecutor): Promise<void> {
  await recordOutboxEvent(tx, ELEMENT_PERMISSIONS_CHANNEL, {});
}

export async function applyElementPermissionsPayload(): Promise<void> {
  await loadElementPermissions();
}

export async function resyncElementPermissions(): Promise<void> {
  await loadElementPermissions();
}
