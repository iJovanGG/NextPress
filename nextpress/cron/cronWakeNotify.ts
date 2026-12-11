import type { DbExecutor } from "NextPress/db/client";
import { recordOutboxEvent } from "NextPress/sync/outboxRecord";
import { cronJobStates, wakeCronJob } from "./cronJobStates";

export const CRON_WAKE_CHANNEL = "cron_wake";

// Call in the transaction of the write that creates the work, then wakeCronJob after the commit:
// the outbox skips the instance that sends an event, so this instance wakes its own job directly.
export async function recordCronWake(tx: DbExecutor, jobKey: string): Promise<void> {
  await recordOutboxEvent(tx, CRON_WAKE_CHANNEL, { jobKey });
}

export function applyCronWakePayload(payload: unknown): void {
  const { jobKey } = (payload ?? {}) as { jobKey?: unknown };
  if (typeof jobKey !== "string") {
    console.warn(`[nextpress] cron wake payload was malformed: ${JSON.stringify(payload)}`);
    return;
  }

  wakeCronJob(jobKey);
}

// Missed events cannot be replayed. Every job that stops when idle has a count, so each one wakes and checks for work.
export function resyncCronJobs(): void {
  for (const jobKey of cronJobStates.keys()) wakeCronJob(jobKey);
}
