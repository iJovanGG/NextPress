import type { DbExecutor } from "NextPress/db/client";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";
import { clearMailTemplates, purgeMailTemplates } from "./mailCache";

export const MAIL_TEMPLATE_INVALIDATE_CHANNEL = "mail_template_invalidate";

// Call in the transaction of the write. The writer sets its own cache directly.
export async function recordMailTemplateInvalidation(tx: DbExecutor, names: string[]): Promise<void> {
  if (names.length === 0) return;

  await recordOutboxEvent(tx, MAIL_TEMPLATE_INVALIDATE_CHANNEL, names);
}

export function applyMailTemplateInvalidationPayload(payload: unknown): void {
  if (!Array.isArray(payload)) {
    console.warn(`[nextpress] mail template invalidation payload was not a list: ${JSON.stringify(payload)}`);
    return;
  }

  purgeMailTemplates(payload.filter((name): name is string => typeof name === "string"));
}

export function resyncMailTemplates(): void {
  clearMailTemplates();
}
