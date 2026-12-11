import type { DbExecutor } from "NextPress/db/client";
import { wakeCronJob } from "NextPress/cron/cronJobStates";
import { recordCronWake } from "NextPress/cron/cronWakeNotify";

export const UPLOAD_SWEEP_KEY = "core:upload-sweep";

// Call in the transaction of the write that creates an upload or marks one for deletion.
export function recordUploadSweepWake(tx: DbExecutor): Promise<void> {
  return recordCronWake(tx, UPLOAD_SWEEP_KEY);
}

// Call after that transaction commits: the sweep may be stopped for lack of work.
export function wakeUploadSweep(): void {
  wakeCronJob(UPLOAD_SWEEP_KEY);
}
