"use server";

import { revalidatePath } from "next/cache";
import {
  createTerm,
  deleteTerm,
  findTerm,
  listTermsPaged,
  termUrlPaths,
  updateTerm,
  type TermInput,
  type TermWriteResult,
} from "NextPress/db/queries/terms";
import {
  listTermPagesForOrder,
  moveTermPages,
  type MoveRun,
  type OrderPagesQuery,
  type OrderPagesResult,
} from "NextPress/db/queries/termPageOrder";
import { findCanonicalRoute } from "NextPress/db/queries/routes";
import { taxonomyTargetType } from "NextPress/routing/routeTypes";
import { ServerException } from "NextPress/server-actions/ServerException";
import { DEFAULT_ORDER_PAGE_SIZE, ORDER_PAGE_SIZES } from "./orderPageSizes";
import type { TableQuery, TableResult } from "NextPress/cpanel-components/table/types";
import { allowedTaxonomy } from "NextPress/guards/taxonomyGuards";
import { db, type DbExecutor } from "NextPress/db/client";
import { purgeMenus } from "NextPress/menus/menuCache";
import { purgeCdnTag, purgeCdnUrlTrees } from "NextPress/cdn/cdnTags";
import { recordMenuInvalidation } from "NextPress/menus/menuInvalidationNotify";
import {
  asTermSortKey,
  DEFAULT_TERM_SORT_KEY,
  routableSlug,
  toTermTableRows,
  type TermTableRow,
} from "./termTableRows";
import type { MoveActionResult, TermActionResult } from "./termActionTypes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { loadOptions } from "NextPress/page-builder/registry/optionsLoader";
import type { SettingOption } from "NextPress/page-builder/element-settings/settingsTypes";

export async function fetchTerms(
  taxonomyName: string,
  query: TableQuery
): Promise<TableResult<TermTableRow>> {
  const taxonomy = await allowedTaxonomy(taxonomyName, "manage");
  if (!taxonomy) return { rows: [], total: 0 };

  const sortKey = asTermSortKey(query.sortKey) ?? DEFAULT_TERM_SORT_KEY;
  const search = query.filters.search || undefined;
  const { listings, total } = await listTermsPaged({
    taxonomyName,
    search,
    sortKey,
    sortDirection: query.sortDirection,
    page: query.page,
    perPage: query.perPage,
  });

  const taxonomySlug = routableSlug(taxonomy);
  const urlPaths = taxonomySlug === null ? undefined : await termUrlPaths(taxonomy, listings.map((listing) => listing.id));

  return { rows: toTermTableRows(listings, sortKey, search, taxonomySlug, urlPaths), total };
}

export async function fetchOrderPages(
  taxonomyName: string,
  termId: number,
  query: Omit<OrderPagesQuery, "termId">
): Promise<OrderPagesResult> {
  const empty = { entries: [], total: 0 };
  if (!(await allowedTaxonomy(taxonomyName, "edit"))) return empty;

  const term = await findTerm(termId);
  if (term?.taxonomy !== taxonomyName) return empty;

  const perPage = ORDER_PAGE_SIZES.includes(query.perPage) ? query.perPage : DEFAULT_ORDER_PAGE_SIZE;
  return listTermPagesForOrder({ ...query, termId, perPage });
}

export async function moveTermPagesAction(
  taxonomyName: string,
  termId: number,
  runs: MoveRun[]
): Promise<MoveActionResult> {
  const taxonomy = await allowedTaxonomy(taxonomyName, "edit");
  if (!taxonomy) return { ok: false, error: "Not allowed." };

  const term = await findTerm(termId);
  if (term?.taxonomy !== taxonomy.name) return { ok: false, error: "Not allowed." };

  try {
    await moveTermPages(termId, runs);
  } catch (error) {
    if (error instanceof ServerException) return { ok: false, error: error.message };
    throw error;
  }

  // Only the term's own page can list the order, so no other URL is refreshed.
  const route = taxonomy.routable
    ? await findCanonicalRoute(taxonomyTargetType(taxonomy.name), termId)
    : undefined;
  if (route) {
    revalidatePath(`/${route.urlPath}`);
    await purgeCdnUrlTrees([route.urlPath]);
  }

  return { ok: true };
}

// The term option counterpart of loadPageOptionChoices: the source is read from
// the registered option, found by its taxonomy and key.
export async function loadTermOptionChoices(
  taxonomyName: string,
  optionKey: string,
  args: Record<string, unknown> = {}
): Promise<SettingOption[]> {
  if (!(await allowedTaxonomy(taxonomyName, "edit"))) {
    throw new Error("[nextpress] not authorised");
  }

  const field = nextpressRegistries.taxonomies
    .optionsFor(taxonomyName)
    .find((option) => option.key === optionKey);
  if (!field || field.type !== "select") return [];

  return loadOptions(field.options, args);
}

export async function createTermAction(
  taxonomyName: string,
  input: TermInput
): Promise<TermActionResult> {
  const taxonomy = await allowedTaxonomy(taxonomyName, "manage");
  if (!taxonomy) return { ok: false, error: "Not allowed." };
  return writeTerm(taxonomy, undefined, (tx) => createTerm(taxonomy, input, tx));
}

export async function updateTermAction(
  taxonomyName: string,
  id: number,
  input: TermInput
): Promise<TermActionResult> {
  const taxonomy = await allowedTaxonomy(taxonomyName, "edit");
  if (!taxonomy) return { ok: false, error: "Not allowed." };
  return writeTerm(taxonomy, id, (tx) => updateTerm(taxonomy, id, input, tx));
}

export async function deleteTermAction(
  taxonomyName: string,
  id: number,
  createRedirectRoute: boolean
): Promise<TermActionResult> {
  const taxonomy = await allowedTaxonomy(taxonomyName, "delete");
  if (!taxonomy) return { ok: false, error: "Not allowed." };
  return writeTerm(taxonomy, id, (tx) => deleteTerm(taxonomy, id, createRedirectRoute, tx));
}

// The menu event commits with the term, so another instance never reloads a
// menu from before it; the local purge waits for the commit.
//
// A term write changes every archive of its taxonomy. The pages under the term's old url move
// or go with it, so their CDN tags go too.
async function oldTermUrl(taxonomy: { name: string }, termId: number): Promise<string | undefined> {
  const urls = await termUrlPaths(taxonomy, [termId]);
  return urls.get(termId);
}

async function writeTerm(
  taxonomy: { name: string },
  termId: number | undefined,
  write: (tx: DbExecutor) => Promise<TermWriteResult>
): Promise<TermActionResult> {
  const oldUrl = termId === undefined ? undefined : await oldTermUrl(taxonomy, termId);
  const result = await db.transaction(async (tx) => {
    const written = await write(tx);
    if (!("error" in written)) await recordMenuInvalidation(tx, written.menuNames);
    return written;
  });

  if ("error" in result) return { ok: false, error: result.error };
  purgeMenus(result.menuNames);
  await purgeCdnTag("archiveLayout", taxonomy.name);
  if (oldUrl !== undefined) await purgeCdnUrlTrees([oldUrl]);
  return { ok: true, id: result.id };
}
