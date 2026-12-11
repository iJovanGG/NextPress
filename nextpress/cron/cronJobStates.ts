import type { ScheduledTask } from "node-cron";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// How many runs in a row found nothing to do, for each job that stops when idle.

export interface CronJobState {
  emptyRuns: number;
}

// On globalThis because Next evaluates a module once per graph, and a wake from a
// server action must reach the counter that the job reads.
declare global {
  var __NEXTPRESS_CRON_JOB_STATES__: Map<string, CronJobState> | undefined;
}

export const cronJobStates = (globalThis.__NEXTPRESS_CRON_JOB_STATES__ ??= new Map<string, CronJobState>());

function stateOf(key: string): CronJobState {
  let state = cronJobStates.get(key);
  if (!state) {
    state = { emptyRuns: 0 };
    cronJobStates.set(key, state);
  }
  return state;
}

// Call after the last await of the run: a wake that came during an await is not undone.
export function resetEmptyRuns(key: string): void {
  stateOf(key).emptyRuns = 0;
}

// Call after the last await of the run. No await may sit between the check and `stop`.
export function countEmptyRun(key: string, threshold: number, task: Pick<ScheduledTask, "stop">): void {
  const state = stateOf(key);
  state.emptyRuns += 1;
  if (state.emptyRuns < threshold) return;

  task.stop();
  console.log(`[nextpress] cron job "${key}" stopped after ${state.emptyRuns} empty runs`);
}

// Work for the job arrived. Does nothing for a job that is not registered.
export function wakeCronJob(key: string): void {
  if (!nextpressRegistries.cron.find(key)) return;

  resetEmptyRuns(key);
  if (nextpressRegistries.cron.start(key)) console.log(`[nextpress] cron job "${key}" woke up`);
}
