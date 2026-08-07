import { isMultiInstance } from "NextPress/config/runtime";
import type { DbExecutor } from "NextPress/db/client";
import { insertOutboxEvent } from "NextPress/db/queries/outboxEvents";
import { getInstanceId } from "./instanceId";

// Call inside the transaction of the write it announces; a rollback discards
// the event, and a failed insert fails the write. A no-op on a single instance.
export async function recordOutboxEvent(
  tx: DbExecutor,
  channel: string,
  payload: unknown
): Promise<void> {
  if (!isMultiInstance()) return;

  await insertOutboxEvent(tx, getInstanceId(), channel, payload);
}
