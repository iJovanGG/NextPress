import type { ScheduledTask } from "node-cron";

export interface CronJobDeclaration {
  // Standard five-field cron expression, validated by node-cron before the job
  // is scheduled.
  schedule: string;
  run: () => Promise<void> | void;
}

export interface RegisteredCronJob extends CronJobDeclaration {
  key: string;
  owner: string;
  runningCronJob: ScheduledTask;
}
