import type { DbExecutor } from "NextPress/db/client";
import {
  settleUploadConfirmation,
  type ConfirmationOutcome,
} from "NextPress/uploads/uploadConfirmationCache";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";

// Carries a confirmation verdict to the other instances, for the case where the
// agent's webhook lands on one process and the browser is waiting in another.
// The queue alone cannot cross that gap.

export const UPLOAD_CONFIRMATION_CHANNEL = "upload_confirmation";

interface Payload {
  uploadId: string;
  outcome: ConfirmationOutcome;
}

// Call in the transaction of the UPDATE that decides the upload.
export async function recordUploadConfirmation(
  tx: DbExecutor,
  uploadId: string,
  outcome: ConfirmationOutcome
): Promise<void> {
  const payload: Payload = { uploadId, outcome };
  await recordOutboxEvent(tx, UPLOAD_CONFIRMATION_CHANNEL, payload);
}

// Exported for the tests: nothing about the shape of a payload from another
// process is guaranteed.
export function applyUploadConfirmationPayload(payload: unknown): void {
  const { uploadId, outcome } = (payload ?? {}) as Partial<Payload>;
  if (typeof uploadId !== "string" || !outcome?.status) {
    console.warn(`[nextpress] upload confirmation payload was malformed: ${JSON.stringify(payload)}`);
    return;
  }

  settleUploadConfirmation(uploadId, outcome);
}
