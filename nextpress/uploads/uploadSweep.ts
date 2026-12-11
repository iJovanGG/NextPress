import { db } from "NextPress/db/client";
import {
  expireFileUpload,
  findExpiredFileUploads,
  findMarkedFileUploads,
  findStrandedFileUploads,
  hasFileUploadWork,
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
import { countEmptyRun, resetEmptyRuns } from "NextPress/cron/cronJobStates";
import type { CronRunContext } from "NextPress/cron/types";
import { UPLOAD_SWEEP_KEY } from "./uploadSweepWake";

// The backstop for uploads nothing ever reported on -- including anything that
// reached the dead letter queue, which is why nothing drains that.


// About 4 minutes at the default schedule. Any upload that waits keeps the job alive, so it needs no
// more than the two runs that a wake during a run can add.
const IDLE_RUNS_BEFORE_STOP = 2;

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

// Each pass returns how many uploads it found.
async function sweepPendingUploads(): Promise<number> {
  const stranded = await findStrandedFileUploads(cutoff(), BATCH);
  if (stranded.length === 0) return 0;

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
  return stranded.length;
}

// How long a commit transaction may run past the deadline it started before.
export const COMMIT_GRACE_SECONDS = 60;

// No browser waits on these, so no event is written.
async function sweepExpiredUploads(): Promise<number> {
  const expired = await findExpiredFileUploads(COMMIT_GRACE_SECONDS, BATCH);
  if (expired.length === 0) return 0;

  console.log(`[nextpress] upload sweep: ${expired.length} expired upload(s)`);

  for (const upload of expired) {
    try {
      await deleteUploadFolder(prefixOf(upload.key), upload.visibility);
      await expireFileUpload(upload.id, COMMIT_GRACE_SECONDS);
    } catch (cause) {
      console.error(`[nextpress] upload sweep: ${upload.id} threw`, cause);
    }
  }
  return expired.length;
}

// Larger than BATCH: a form delete can mark thousands of uploads at once.
const MARKED_BATCH = 100;

// Uploads of deleted submissions. No browser waits on these, so no event is written.
async function sweepMarkedUploads(): Promise<number> {
  const marked = await findMarkedFileUploads(MARKED_BATCH);
  await removeMarkedUploads(marked);
  return marked.length;
}

// True when any pass found an upload.
export async function sweepStrandedUploads(): Promise<boolean> {
  const stranded = await sweepPendingUploads();
  const expired = await sweepExpiredUploads();
  const marked = await sweepMarkedUploads();
  return stranded + expired + marked > 0;
}

// A run that swept nothing is empty only if no upload waits, because an upload that waits has no wake to come.
export async function runUploadSweepJob(context: CronRunContext): Promise<void> {
  if (await sweepStrandedUploads()) return resetEmptyRuns(UPLOAD_SWEEP_KEY);
  if (await hasFileUploadWork()) return resetEmptyRuns(UPLOAD_SWEEP_KEY);

  countEmptyRun(UPLOAD_SWEEP_KEY, IDLE_RUNS_BEFORE_STOP, context.task);
}

export function registerUploadSweep(): void {
  nextpressRegistries.cron.add(CORE_KEY, UPLOAD_SWEEP_KEY, {
    schedule: schedule(),
    run: runUploadSweepJob,
  });
}
