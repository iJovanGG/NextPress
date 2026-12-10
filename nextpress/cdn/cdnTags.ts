import { getRequestContext } from "NextPress/request-store/requestStore";
import {
  deleteAllRouteCdnTags,
  deleteRouteCdnTree,
  deleteRouteCdnTag,
} from "NextPress/db/queries/routeCdnTags";

export const cdnTag = (name: string, value: string) => `${name}:${value}`;

// Does nothing outside a public page render, so shared code can call it anywhere.
export function addCdnTag(name: string, value: string): void {
  getRequestContext()?.cdnTags?.add(cdnTag(name, value));
}

// Returns the deleted paths.
export function purgeCdnTag(name: string, value: string): Promise<string[]> {
  return deleteRouteCdnTag(cdnTag(name, value));
}

export function cdnPurgeAll(): Promise<void> {
  return deleteAllRouteCdnTags();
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
  for (const url of urls) await deleteRouteCdnTree(`/${url}`);
}

