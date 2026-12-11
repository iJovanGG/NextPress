import type { ScheduledTask, TaskContext } from "node-cron";

// The registry fills `task` with the task that it holds, so a job can stop itself.
export interface CronRunContext extends TaskContext {
  task: ScheduledTask;
}

export interface CronJobDeclaration {
  // Standard five-field cron expression, validated by node-cron before the job
  // is scheduled.
  schedule: string;
  run: (context: CronRunContext) => Promise<void> | void;
}

export interface RegisteredCronJob extends CronJobDeclaration {
  key: string;
  owner: string;
  runningCronJob: ScheduledTask;
}
