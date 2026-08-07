import { CORE_KEY } from "NextPress/addons/types";
import { isMultiInstance } from "NextPress/config/runtime";
import { deleteOutboxEventsOlderThan } from "NextPress/db/queries/outboxEvents";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export const OUTBOX_CLEANUP_KEY = "core:outbox-cleanup";

const RETENTION_MS = 24 * 60 * 60_000;

// Every instance runs it: a second DELETE of the same events does no harm.
export async function cleanupOutbox(): Promise<void> {
  await deleteOutboxEventsOlderThan(new Date(Date.now() - RETENTION_MS));
}

export function registerOutboxCleanup(): void {
  if (!isMultiInstance()) return;

  nextpressRegistries.cron.add(CORE_KEY, OUTBOX_CLEANUP_KEY, {
    schedule: "0 * * * *",
    run: cleanupOutbox,
  });
}
