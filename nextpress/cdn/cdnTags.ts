import { getRequestContext } from "NextPress/request-store/requestStore";
import { addCdnPurgeAction } from "NextPress/db/queries/cdnPurgeActions";
import { db } from "NextPress/db/client";
import { wakeCronJob } from "NextPress/cron/cronJobStates";
import { recordCronWake } from "NextPress/cron/cronWakeNotify";
import { isCdnPurgeOn } from "./cdnPurgeConfig";
import { CDN_PURGE_JOB_KEY } from "./purgeJob";
import { PAGE_TAG, PURGE_EVERYTHING, encodeCdnTag, pathPurgeTag } from "./cacheTags";
import {
  deleteAllRouteCdnTags,
  deleteRouteCdnTree,
  deleteRouteCdnTag,
  saveRouteCdnTags,
  updateRouteCdnTags,
} from "NextPress/db/queries/routeCdnTags";

export const cdnTag = (name: string, value: string) => `${name}:${value}`;

// Does nothing outside a public page render, so shared code can call it anywhere.
// `path` is core's: an addon tag named `path` would make a path purge hit its pages.
export function addCdnTag(name: string, value: string): void {
  if (name.toLowerCase() === "path") throw new Error('The CDN tag name "path" is reserved.');
  getRequestContext()?.cdnTags?.add(cdnTag(name, value));
}

// Writes the tags of a finished render. A render that started with stored tags, and finds them gone, was
// overtaken by a change: Cloudflare may hold its old page, so the path is purged again.
export async function recordRouteTags(path: string, tags: string[], hadStoredTags: boolean): Promise<void> {
  if (!hadStoredTags) return saveRouteCdnTags(path, tags);

  const updated = await updateRouteCdnTags(path, tags);
  if (!updated) await requestCdnTagPurge(pathPurgeTag(path));
}

// Queues a purge that the purge job sends after the delay. Does nothing while the CDN purge is off.
export async function requestCdnTagPurge(tag: string): Promise<void> {
  if (isCdnPurgeOn()) await queueCdnPurge(tag);
}

// Queues a purge of the whole Cloudflare cache: pages, addon files, build files and images.
export async function requestCdnPurgeEverything(): Promise<void> {
  if (isCdnPurgeOn()) await queueCdnPurge(PURGE_EVERYTHING);
}

// The event is saved with the action, so the other instances cannot miss an action that is queued.
async function queueCdnPurge(action: string): Promise<void> {
  await db.transaction(async (tx) => {
    await addCdnPurgeAction(action, tx);
    await recordCronWake(tx, CDN_PURGE_JOB_KEY);
  });
  wakeCronJob(CDN_PURGE_JOB_KEY);
}

// Returns the deleted paths.
export async function purgeCdnTag(name: string, value: string): Promise<string[]> {
  const deleted = await deleteRouteCdnTag(cdnTag(name, value));
  await requestCdnTagPurge(encodeCdnTag(name, value));
  return deleted;
}

// Purges every cached page, but not the addon files, build files and images, which carry no `page` tag.
export async function cdnPurgeAllPages(): Promise<void> {
  await deleteAllRouteCdnTags();
  await requestCdnTagPurge(PAGE_TAG);
}

export async function purgeCdnMenus(menuNames: string[]): Promise<void> {
  for (const menuName of menuNames) await purgeCdnTag("menu", menuName);
}

// Pages that list pages of a type show it only while it is published, so the caller
// passes the types of the pages that were published before or after its change.
export async function purgeCdnPageLists(pageTypes: string[]): Promise<void> {
  for (const pageType of new Set(pageTypes)) await purgeCdnTag("pageList", pageType);
}

// `urls` have no leading slash. A moved or deleted page or term takes the pages under its url with it.
export async function purgeCdnUrlTrees(urls: string[]): Promise<void> {
  for (const url of urls) {
    await deleteRouteCdnTree(`/${url}`);
    await requestCdnTagPurge(pathPurgeTag(`/${url}`));
  }
}

