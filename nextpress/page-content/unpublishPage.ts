import type { DbExecutor } from "NextPress/db/client";
import { deleteRouteMenuItems } from "NextPress/db/queries/menus";
import { findPageRoute, pageRouteUrls, type SavedPageRoute } from "NextPress/db/queries/routes";
import { clearSpecialType, mergeMoves, NO_MOVE } from "NextPress/special-pages/assignSpecialPage";
import { registeredSpecialType } from "NextPress/special-pages/specialPageProtection";

interface UnpublishedPage {
  id: number;
  pageType: string;
  specialType?: string;
}

// A page that leaves the published status drops out of every menu, as a deleted page does.
async function unlinkFromMenus(page: UnpublishedPage, executor: DbExecutor): Promise<string[]> {
  const route = await findPageRoute(page.pageType, page.id, executor);
  if (!route) return [];
  return deleteRouteMenuItems(route.id, executor);
}

// Runs after the status write, in the caller's transaction. Returns the menus to purge and the URLs to revalidate after the commit.
export async function unpublishPage(page: UnpublishedPage, executor: DbExecutor): Promise<SavedPageRoute> {
  const urls = await pageRouteUrls(page.pageType, page.id, executor);
  const menuNames = await unlinkFromMenus(page, executor);
  let cleared = NO_MOVE;
  if (registeredSpecialType(page) !== undefined) cleared = await clearSpecialType(page.id, executor);
  return mergeMoves({ menuNames, urls }, cleared);
}
