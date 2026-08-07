import type { DbExecutor } from "NextPress/db/client";
import { isUniqueViolation } from "NextPress/db/isUniqueViolation";
import { findPageById, type PageEntry } from "NextPress/db/queries/pages";
import { savePageRoute, type SavedPageRoute } from "NextPress/db/queries/routes";
import {
  findSpecialTypeHolderId,
  setPageSpecialType,
} from "NextPress/db/queries/specialPages";
import { pageTargetType } from "NextPress/routing/routeTypes";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { staticRouteSlug } from "./specialPageRegistry";
import { protectedPageError, registeredStaticRoute } from "./specialPageProtection";

// A refusal the admin can act on, as opposed to a failure of the database.
export class SpecialPageRefusal extends Error {}

export const NO_MOVE: SavedPageRoute = { menuNames: [], urls: [] };

// Throws SpecialPageRefusal unless the page may take the type.
async function requireFreeType(name: string, page: PageEntry, executor: DbExecutor): Promise<void> {
  const declared = nextpressRegistries.specialPages.get(name);
  if (!declared) throw new SpecialPageRefusal(`"${name}" is not a special page.`);

  if (page.pageType !== CORE_PAGE_TYPE) {
    throw new SpecialPageRefusal(`Only a page can be the ${declared.label} page.`);
  }
  if (page.status !== "published") {
    throw new SpecialPageRefusal(`The ${declared.label} page must be published.`);
  }
  if ((await findSpecialTypeHolderId(name, executor)) !== undefined) {
    throw new SpecialPageRefusal(
      `Another page is the ${declared.label} page. Replace it from Settings → Special pages.`
    );
  }
}

async function findPageOrRefuse(pageId: number, executor: DbExecutor): Promise<PageEntry> {
  const page = await findPageById(pageId, executor);
  if (!page) throw new SpecialPageRefusal("That page no longer exists.");
  return page;
}

export function mergeMoves(first: SavedPageRoute, second: SavedPageRoute): SavedPageRoute {
  return {
    menuNames: [...new Set([...first.menuNames, ...second.menuNames])],
    urls: [...new Set([...first.urls, ...second.urls])],
  };
}

// Puts the page's route at the root under `slug`.
function moveToRootSlug(
  page: PageEntry,
  slug: string,
  createRedirectRoute: boolean,
  executor: DbExecutor
): Promise<SavedPageRoute> {
  return savePageRoute(
    page.pageType,
    page.id,
    slug,
    page.title,
    { parentId: null, targetType: pageTargetType(page.pageType) },
    null,
    createRedirectRoute,
    executor
  );
}

// The old URL redirects to the fixed one. The home route has an empty slug.
async function moveToFixedUrl(page: PageEntry, staticRoute: string, executor: DbExecutor): Promise<SavedPageRoute> {
  try {
    return await moveToRootSlug(page, staticRouteSlug(staticRoute), true, executor);
  } catch (error) {
    if (isUniqueViolation(error)) throw new SpecialPageRefusal(`Another page already uses ${staticRoute}.`);
    throw error;
  }
}

// Clears the type. A page at a fixed URL goes back to its own slug at the root,
// with no redirect.
async function clearType(page: PageEntry, executor: DbExecutor): Promise<SavedPageRoute> {
  await setPageSpecialType(page.id, null, executor);
  const staticRoute = registeredStaticRoute(page);
  return staticRoute === undefined ? NO_MOVE : moveToRootSlug(page, page.slug, false, executor);
}

// A type without a registered default must keep a page. A stored type that is not
// registered has no rule.
async function leaveType(page: PageEntry, executor: DbExecutor): Promise<SavedPageRoute> {
  if (page.specialType === undefined) return NO_MOVE;

  const error = protectedPageError(page);
  if (error) throw new SpecialPageRefusal(error);
  return clearType(page, executor);
}

async function giveType(name: string, page: PageEntry, executor: DbExecutor): Promise<SavedPageRoute> {
  await setPageSpecialType(page.id, name, executor);
  const { staticRoute } = nextpressRegistries.specialPages.get(name)!;
  return staticRoute === undefined ? NO_MOVE : moveToFixedUrl(page, staticRoute, executor);
}

// Sets or changes the type of the page. The new type is checked before the old one
// is cleared, and a refusal rolls back only this change.
export async function setSpecialType(
  pageId: number,
  name: string,
  executor: DbExecutor
): Promise<SavedPageRoute> {
  return executor.transaction(async (tx) => {
    const page = await findPageOrRefuse(pageId, tx);
    if (page.specialType === name) return NO_MOVE;

    await requireFreeType(name, page, tx);
    const left = await leaveType(page, tx);
    const arrived = await giveType(name, page, tx);
    return mergeMoves(left, arrived);
  });
}

export async function clearSpecialType(pageId: number, executor: DbExecutor): Promise<SavedPageRoute> {
  return executor.transaction(async (tx) => {
    const page = await findPageOrRefuse(pageId, tx);
    return leaveType(page, tx);
  });
}

// Moves the type to a different page, with no registered default rule for the old
// one. The old page leaves the fixed URL first, since the unique indexes check each statement.
export async function reassignSpecialPage(
  name: string,
  pageId: number,
  executor: DbExecutor
): Promise<SavedPageRoute> {
  return executor.transaction(async (tx) => {
    const holderId = await findSpecialTypeHolderId(name, tx);
    if (holderId === pageId) throw new SpecialPageRefusal(`That page already holds "${name}".`);
    if (holderId === undefined) throw new SpecialPageRefusal(`No page holds "${name}" to move.`);

    const holder = await findPageOrRefuse(holderId, tx);
    const left = await clearType(holder, tx);
    const arrived = await setSpecialType(pageId, name, tx);
    return mergeMoves(left, arrived);
  });
}
