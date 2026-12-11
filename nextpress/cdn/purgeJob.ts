import { CORE_KEY } from "NextPress/addons/types";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { withCdnPurgeLock, type DueCdnPurge } from "NextPress/db/queries/cdnPurgeActions";
import { countEmptyRun, resetEmptyRuns } from "NextPress/cron/cronJobStates";
import type { CronRunContext } from "NextPress/cron/types";
import { PAGE_TAG, PURGE_EVERYTHING } from "./cacheTags";
import { cdnPurgeSettings, isCdnPurgeOn, purgeIntervalSeconds, purgeSchedule } from "./cdnPurgeConfig";

export const CDN_PURGE_JOB_KEY = "core:cdn-purge";

const REQUEST_TIMEOUT_MS = 15_000;

const MIN_IDLE_RUNS_BEFORE_STOP = 10;

// An action waits for its delay, so the job must outlast the delay by two runs.
function idleRunsBeforeStop(): number {
  const settings = cdnPurgeSettings();
  const interval = purgeIntervalSeconds(settings.requestsPerMinute);
  return Math.max(MIN_IDLE_RUNS_BEFORE_STOP, Math.ceil(settings.delaySeconds / interval) + 2);
}

interface PurgeBatch {
  body: object;
  // The queued actions that this request covers.
  ids: number[];
}

// The whole cache goes in one request, and it covers every other due action.
function everythingBatch(due: DueCdnPurge[]): PurgeBatch | undefined {
  if (!due.some((purge) => purge.action === PURGE_EVERYTHING)) return undefined;
  return { body: { purge_everything: true }, ids: due.map((purge) => purge.id) };
}

// A due `page` covers every other tag, because every cached page carries it.
function pageBatch(due: DueCdnPurge[]): PurgeBatch | undefined {
  if (!due.some((purge) => purge.action === PAGE_TAG)) return undefined;
  return { body: { tags: [PAGE_TAG] }, ids: due.map((purge) => purge.id) };
}

function tagBatch(due: DueCdnPurge[], tagsPerRequest: number): PurgeBatch | undefined {
  const tags = [...new Set(due.map((purge) => purge.action))].slice(0, tagsPerRequest);
  if (tags.length === 0) return undefined;

  const ids = due.filter((purge) => tags.includes(purge.action)).map((purge) => purge.id);
  return { body: { tags }, ids };
}

// True only when Cloudflare accepted the request. That means it took the purge, not that it finished.
async function sendPurge(body: object): Promise<boolean> {
  const url = `https://api.cloudflare.com/client/v4/zones/${process.env.CLOUDFLARE_ZONE_ID}/purge_cache`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.CLOUDFLARE_CACHE_PURGE_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const answer = (await response.json().catch(() => undefined)) as { success?: boolean; errors?: unknown } | undefined;
    if (response.ok && answer?.success === true) return true;

    console.error(`[nextpress] CDN purge failed: HTTP ${response.status}`, answer?.errors ?? []);
  } catch (cause) {
    console.error("[nextpress] CDN purge request threw", cause);
  }
  return false;
}

// One instance at a time, and at most one request in each interval. Failed actions stay queued.
// True only when the run read the queue and found nothing due. A run that the lock or the interval
// blocked read nothing, and a run that called Cloudflare, accepted or not, leaves work behind.
export async function runCdnPurge(): Promise<boolean> {
  if (!isCdnPurgeOn()) return true;

  let idle = false;
  const settings = cdnPurgeSettings();
  await withCdnPurgeLock(async (queue) => {
    if (await queue.isInsideInterval(purgeIntervalSeconds(settings.requestsPerMinute))) return;

    const due = await queue.listDue(settings.delaySeconds);
    const batch = everythingBatch(due) ?? pageBatch(due) ?? tagBatch(due, settings.tagsPerRequest);
    if (batch === undefined) {
      idle = true;
      return;
    }

    if (!(await sendPurge(batch.body))) return;
    await queue.deleteDue(batch.ids);
    await queue.markRequested();
  });
  return idle;
}

export async function runCdnPurgeJob(context: CronRunContext): Promise<void> {
  const idle = await runCdnPurge();

  if (idle) countEmptyRun(CDN_PURGE_JOB_KEY, idleRunsBeforeStop(), context.task);
  else resetEmptyRuns(CDN_PURGE_JOB_KEY);
}

export function registerCdnPurgeJob(): void {
  if (!isCdnPurgeOn()) return;

  nextpressRegistries.cron.add(CORE_KEY, CDN_PURGE_JOB_KEY, {
    schedule: purgeSchedule(cdnPurgeSettings().requestsPerMinute),
    run: runCdnPurgeJob,
  });
}
