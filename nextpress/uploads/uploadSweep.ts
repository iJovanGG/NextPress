import { db } from "NextPress/db/client";
import {
  expireFileUpload,
  findExpiredFileUploads,
  findMarkedFileUploads,
  findStrandedFileUploads,
  settleFileUpload,
  type FileUpload,
} from "NextPress/db/queries/fileUploads";
import { failMediaUpload } from "NextPress/db/queries/media";
import { deleteUploadFolder } from "NextPress/media/storage";
import { prefixOf } from "NextPress/media/uploadPolicy";
import { UPLOAD_EXPIRY_SECONDS } from "NextPress/media/uploadFlags";
import { settleUploadConfirmation, type ConfirmationOutcome } from "NextPress/uploads/uploadConfirmationCache";
import { recordUploadConfirmation } from "NextPress/uploads/uploadConfirmationNotify";
import { removeMarkedUploads } from "NextPress/uploads/removeMarkedUpload";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_KEY } from "NextPress/addons/types";

// The backstop for uploads nothing ever reported on -- including anything that
// reached the dead letter queue, which is why nothing drains that.

export const UPLOAD_SWEEP_KEY = "core:upload-sweep";

// Derived so the two cannot drift.
const SWEEP_MINUTES = Math.max(1, Math.round(UPLOAD_EXPIRY_SECONDS / 60));

const DEFAULT_SCHEDULE = `*/${SWEEP_MINUTES} * * * *`;

// Only for watching the sweep without waiting out the interval.
function schedule(): string {
  return process.env.NEXTPRESS_UPLOAD_SWEEP_CRON || DEFAULT_SCHEDULE;
}

// A backlog drains over several passes rather than one long one.
const BATCH = 25;

// What a verifier needs after the URL lapses: the event, a sniff, the
// transforms and the notify retries. Too short destroys an upload mid-flight.
export const VERIFICATION_GRACE_SECONDS = 30;

function cutoff(): Date {
  const age = (UPLOAD_EXPIRY_SECONDS + VERIFICATION_GRACE_SECONDS) * 1000;
  return new Date(Date.now() - age);
}

const SWEEP_OUTCOME: ConfirmationOutcome = {
  status: "failed",
  reason: "The upload was not verified in time.",
};

// False when a verdict arrived first: that verdict stands.
async function failStranded(upload: FileUpload): Promise<boolean> {
  const failed = await db.transaction(async (tx) => {
    if (!(await settleFileUpload(upload.id, "failed", tx))) return false;

    if (upload.mediaId !== null) await failMediaUpload(upload.mediaId, tx);
    await recordUploadConfirmation(tx, upload.id, SWEEP_OUTCOME);
    return true;
  });

  // After the commit: waking a waiter earlier has it read the upload as pending.
  if (failed) settleUploadConfirmation(upload.id, SWEEP_OUTCOME);
  return failed;
}

async function sweepPendingUploads(): Promise<void> {
  const stranded = await findStrandedFileUploads(cutoff(), BATCH);
  if (stranded.length === 0) return;

  console.log(`[nextpress] upload sweep: ${stranded.length} stranded upload(s)`);

  for (const upload of stranded) {
    try {
      // Objects first: a crash between the two leaves the upload pending and so
      // still sweepable, rather than failed with objects nothing names.
      await deleteUploadFolder(prefixOf(upload.key), upload.visibility);
      await failStranded(upload);
    } catch (cause) {
      // One unreachable bucket must not end the pass; the upload stays sweepable.
      console.error(`[nextpress] upload sweep: ${upload.id} threw`, cause);
    }
  }
}

// How long a commit transaction may run past the deadline it started before.
export const COMMIT_GRACE_SECONDS = 60;

// No browser waits on these, so no event is written.
async function sweepExpiredUploads(): Promise<void> {
  const expired = await findExpiredFileUploads(COMMIT_GRACE_SECONDS, BATCH);
  if (expired.length === 0) return;

  console.log(`[nextpress] upload sweep: ${expired.length} expired upload(s)`);

  for (const upload of expired) {
    try {
      await deleteUploadFolder(prefixOf(upload.key), upload.visibility);
      await expireFileUpload(upload.id, COMMIT_GRACE_SECONDS);
    } catch (cause) {
      console.error(`[nextpress] upload sweep: ${upload.id} threw`, cause);
    }
  }
}

// Larger than BATCH: a form delete can mark thousands of uploads at once.
const MARKED_BATCH = 100;

// Uploads of deleted submissions. No browser waits on these, so no event is written.
async function sweepMarkedUploads(): Promise<void> {
  const marked = await findMarkedFileUploads(MARKED_BATCH);
  await removeMarkedUploads(marked);
}

export async function sweepStrandedUploads(): Promise<void> {
  await sweepPendingUploads();
  await sweepExpiredUploads();
  await sweepMarkedUploads();
}

export function registerUploadSweep(): void {
  nextpressRegistries.cron.add(CORE_KEY, UPLOAD_SWEEP_KEY, {
    schedule: schedule(),
    run: sweepStrandedUploads,
  });
}
