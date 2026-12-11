import cron from "node-cron";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { CronJobDeclaration, CronRunContext, RegisteredCronJob } from "./types";

// Every scheduled job in one map keyed by name, holding the running task beside
// its owner so an addon can be unloaded without stopping anyone else's.
//
// The task is a live timer, not a declaration: registering twice under one key
// would leave the first still firing with nothing holding it, so a replaced key
// is stopped before the new task is scheduled.

// A job that throws must not take the process with it. node-cron does not catch
// for us, and an unhandled rejection in a timer has no request to fail.
async function guard(key: string, run: CronJobDeclaration["run"], context: CronRunContext): Promise<void> {
  try {
    await run(context);
  } catch (cause) {
    console.error(`[nextpress] cron job "${key}" threw`, cause);
  }
}

export class CronRegistry {
  private jobs = new AddonKeyedMap<RegisteredCronJob>();

  add(owner: string, key: string, declaration: CronJobDeclaration): void {
    if (!cron.validate(declaration.schedule)) {
      throw new Error(
        `[nextpress] cron job "${key}" has an invalid schedule "${declaration.schedule}"`
      );
    }

    // Stopped, not just overwritten: the old timer would otherwise keep firing
    // with nothing in the registry pointing at it.
    this.remove(key);

    const runningCronJob = cron.schedule(declaration.schedule, (context) =>
      guard(key, declaration.run, { ...context, task: runningCronJob })
    );

    this.jobs.set(owner, key, { ...declaration, key, owner, runningCronJob });
  }

  find(key: string): RegisteredCronJob | undefined {
    return this.jobs.get(key);
  }

  values(): RegisteredCronJob[] {
    return this.jobs.values();
  }

  // True when the task was stopped and is running again. A running task is left alone.
  start(key: string): boolean {
    const held = this.jobs.get(key);
    if (!held || held.runningCronJob.getStatus() !== "stopped") return false;

    held.runningCronJob.start();
    return true;
  }

  remove(key: string): void {
    const held = this.jobs.get(key);
    if (!held) return;

    held.runningCronJob.stop();
    this.jobs.delete(key);
  }

  // Everything one owner scheduled. Each task is stopped before the index drops
  // it, so no timer outlives its entry.
  removeOwner(owner: string): void {
    for (const job of this.jobs.valuesFor(owner)) job.runningCronJob.stop();
    this.jobs.deleteAddon(owner);
  }
}
