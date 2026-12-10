"use server";

import { revalidatePath } from "next/cache";
import { purgeCdnMenus, purgeCdnPageLists, purgeCdnUrlTrees } from "NextPress/cdn/cdnTags";
import { deletePageById, findPageById, uniqueSlug, updatePageById, type PageEntry } from "NextPress/db/queries/pages";
import type { DbExecutor } from "NextPress/db/client";
import { deleteRoute, findPageRoute, pageRouteUrls, type SavedPageRoute } from "NextPress/db/queries/routes";
import { menuNamesInBranch } from "NextPress/db/queries/menus";
import { purgeMenus } from "NextPress/menus/menuCache";
import { pageContentTransaction } from "NextPress/page-content/pageContentNotify";
import { recordMenuInvalidation } from "NextPress/menus/menuInvalidationNotify";
import {
  canCurrentUserDeletePage,
  canCurrentUserEditPage,
  canCurrentUserPurgePage,
} from "NextPress/guards/pageGuards";
import { unpublishPage } from "NextPress/page-content/unpublishPage";
import { TRASHED_PAGE_ERROR } from "NextPress/guards/pageTypeGuards";
import type { PageActionResult } from "./pageActionTypes";
import { deletePageStylesheet } from "NextPress/page-builder/pageStylesheet";
import { protectedPageError, registeredSpecialType } from "NextPress/special-pages/specialPageProtection";
import { clearSpecialType, mergeMoves, NO_MOVE } from "NextPress/special-pages/assignSpecialPage";

// Reported rather than thrown, as savePage does: the table shows the message.
// GONE_TEXT stays distinct from DENIED_TEXT although the guards refuse both alike: the
// caller is a table on a screen the viewer already passed, so "the page is
// gone" is useful there rather than an existence leak.
const GONE_TEXT = "That page no longer exists.";
const DENIED_TEXT = "You cannot delete that page.";
const EDIT_DENIED_TEXT = "You cannot edit that page.";
const NOTHING_CHANGED_TEXT = "No page was changed.";

// Thrown inside the transaction, so one refused page rolls back the whole list.
class PageRefusal extends Error {}

function refusePage(page: PageEntry, reason: string): never {
  throw new PageRefusal(`"${page.title || page.slug}": ${reason} ${NOTHING_CHANGED_TEXT}`);
}

function refuseGonePage(): never {
  throw new PageRefusal(`${GONE_TEXT} ${NOTHING_CHANGED_TEXT}`);
}

// The reason a page may not change, or undefined when it may.
type PageCheck = (page: PageEntry) => Promise<string | undefined>;
// Changes one checked page and returns the menus and URLs it touched.
type PageChange = (page: PageEntry, tx: DbExecutor) => Promise<SavedPageRoute>;

interface ChangedPages {
  pages: PageEntry[];
  moves: SavedPageRoute;
}

// Checks and changes every page in one transaction. Menu purges and revalidation are the caller's, after the commit.
async function changePages(
  ids: number[],
  check: PageCheck,
  change: PageChange
): Promise<ChangedPages | { ok: false; error: string }> {
  try {
    return await pageContentTransaction(async (tx) => {
      const changed: ChangedPages = { pages: [], moves: NO_MOVE };
      for (const id of ids) {
        const page = await findPageById(id, tx);
        if (!page) refuseGonePage();

        const reason = await check(page);
        if (reason) refusePage(page, reason);

        const moves = await change(page, tx);
        changed.moves = mergeMoves(changed.moves, moves);
        changed.pages.push(page);
      }
      await recordMenuInvalidation(tx, changed.moves.menuNames);
      return changed;
    });
  } catch (error) {
    if (error instanceof PageRefusal) return { ok: false, error: error.message };
    throw error;
  }
}

async function purgeAfterPageChange({ moves, pages }: ChangedPages): Promise<void> {
  purgeMenus(moves.menuNames);
  for (const url of moves.urls) revalidatePath(`/${url}`);
  await purgeCdnUrlTrees(moves.urls);
  await purgeCdnMenus(moves.menuNames);
  // Only a page that was published is in a list.
  const published = pages.filter((page) => page.status === "published");
  await purgeCdnPageLists(published.map((page) => page.pageType));
}

// The page's url and its redirects 404 from here on; any route under it moves
// up to the page's own parent. Purging a trashed page finds no route left.
// Returns the menus that linked to it, read before the delete nulls route_id,
// and the urls it had.
async function deletePageRoute(page: PageEntry, executor: DbExecutor): Promise<SavedPageRoute> {
  const route = await findPageRoute(page.pageType, page.id, executor);
  if (!route) return NO_MOVE;

  const urls = await pageRouteUrls(page.pageType, page.id, executor);
  const menuNames = await menuNamesInBranch(route.id, executor);
  await deleteRoute(route.id, route.refId, true, executor);
  return { menuNames, urls };
}

// A registered type leaves the page first, so a fixed URL shows its default. A
// type without a registered default was refused before this.
async function clearTypeAndDeleteRoute(page: PageEntry, executor: DbExecutor): Promise<SavedPageRoute> {
  let cleared = NO_MOVE;
  if (registeredSpecialType(page) !== undefined) cleared = await clearSpecialType(page.id, executor);
  const deleted = await deletePageRoute(page, executor);
  return mergeMoves(cleared, deleted);
}

async function deleteRefusal(page: PageEntry): Promise<string | undefined> {
  if (!(await canCurrentUserDeletePage(page))) return DENIED_TEXT;
  return undefined;
}

async function trashRefusal(page: PageEntry): Promise<string | undefined> {
  return (await deleteRefusal(page)) ?? protectedPageError(page);
}

// Trashing, not deleting: the page keeps its content, its author and its
// stylesheet in R2, and deletedAt orders the trash view. Both columns are written together -- status
// decides whether a page is trashed, deletedAt only when it happened.
async function trashOne(page: PageEntry, tx: DbExecutor): Promise<SavedPageRoute> {
  const removed = await clearTypeAndDeleteRoute(page, tx);
  const trashed = await updatePageById(page.id, { status: "trash", deletedAt: new Date() }, tx);
  if (!trashed) refuseGonePage();
  return removed;
}

export async function trashPages(ids: number[]): Promise<PageActionResult> {
  const changed = await changePages(ids, trashRefusal, trashOne);
  if ("error" in changed) return changed;

  // The public URLs they occupied now serve nothing.
  await purgeAfterPageChange(changed);
  return { ok: true };
}

// Always to draft, so a published page does not go public again without passing publish_*.
// Its slug gets a suffix if another page took it while it was in the trash.
async function restoreOne(page: PageEntry, tx: DbExecutor): Promise<SavedPageRoute> {
  const slug = await uniqueSlug(page.slug, page.pageType, page.id, tx);
  const restored = await updatePageById(page.id, { status: "draft", deletedAt: null, slug }, tx);
  if (!restored) refuseGonePage();
  return NO_MOVE;
}

export async function restorePages(ids: number[]): Promise<PageActionResult> {
  const changed = await changePages(ids, deleteRefusal, restoreOne);
  if ("error" in changed) return changed;
  return { ok: true };
}

// The same rules as an unpublish in the builder save.
async function draftRefusal(page: PageEntry): Promise<string | undefined> {
  if (!(await canCurrentUserEditPage(page))) return EDIT_DENIED_TEXT;
  if (page.status === "trash") return TRASHED_PAGE_ERROR;
  return protectedPageError(page);
}

// A page that is already a draft stays as it is.
async function draftOne(page: PageEntry, tx: DbExecutor): Promise<SavedPageRoute> {
  if (page.status === "draft") return NO_MOVE;

  const drafted = await updatePageById(page.id, { status: "draft" }, tx);
  if (!drafted) refuseGonePage();
  return unpublishPage(page, tx);
}

export async function draftPages(ids: number[]): Promise<PageActionResult> {
  const changed = await changePages(ids, draftRefusal, draftOne);
  if ("error" in changed) return changed;

  await purgeAfterPageChange(changed);
  return { ok: true };
}

// Permanent, and checked on ownership alone: a trashed page's status is
// "trash", so the published-ness that gated the trashing is already gone.
async function purgeRefusal(page: PageEntry): Promise<string | undefined> {
  if (!(await canCurrentUserPurgePage(page))) return DENIED_TEXT;
  return protectedPageError(page);
}

async function purgeOne(page: PageEntry, tx: DbExecutor): Promise<SavedPageRoute> {
  const removed = await clearTypeAndDeleteRoute(page, tx);
  const deleted = await deletePageById(page.id, tx);
  if (!deleted) refuseGonePage();
  return removed;
}

export async function purgePages(ids: number[]): Promise<PageActionResult> {
  const changed = await changePages(ids, purgeRefusal, purgeOne);
  if ("error" in changed) return changed;

  await purgeAfterPageChange(changed);
  // A failed delete only logs, so one file left behind does not stop the others.
  for (const page of changed.pages) await deletePageStylesheet(page.meta);
  return { ok: true };
}
