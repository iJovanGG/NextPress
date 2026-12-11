import { CORE_KEY } from "NextPress/addons/types";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { withCdnPurgeLock, type DueCdnPurge } from "NextPress/db/queries/cdnPurgeActions";
import { PAGE_TAG, PURGE_EVERYTHING } from "./cacheTags";
import { cdnPurgeSettings, isCdnPurgeOn, purgeIntervalSeconds, purgeSchedule } from "./cdnPurgeConfig";

export const CDN_PURGE_JOB_KEY = "core:cdn-purge";

const REQUEST_TIMEOUT_MS = 15_000;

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
export async function runCdnPurge(): Promise<void> {
  if (!isCdnPurgeOn()) return;

  const settings = cdnPurgeSettings();
  await withCdnPurgeLock(async (queue) => {
    if (await queue.isInsideInterval(purgeIntervalSeconds(settings.requestsPerMinute))) return;

    const due = await queue.listDue(settings.delaySeconds);
    const batch = everythingBatch(due) ?? pageBatch(due) ?? tagBatch(due, settings.tagsPerRequest);
    if (batch === undefined) return;

    if (!(await sendPurge(batch.body))) return;
    await queue.deleteDue(batch.ids);
    await queue.markRequested();
  });
}

export function registerCdnPurgeJob(): void {
  if (!isCdnPurgeOn()) return;

  nextpressRegistries.cron.add(CORE_KEY, CDN_PURGE_JOB_KEY, {
    schedule: purgeSchedule(cdnPurgeSettings().requestsPerMinute),
    run: runCdnPurge,
  });
}
