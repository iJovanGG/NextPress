import { and, asc, count, desc, eq, ilike, inArray, like, or, sql } from "drizzle-orm";
import { db, type DbExecutor } from "../client";
import { terms } from "../schema/terms";
import { routes } from "../schema/routes";
import { taxonomyTargetType } from "NextPress/routing/routeTypes";
import type { RegisteredTaxonomy, TermOptionValues } from "NextPress/registries/types/taxonomies";
import { mergeTermOptions, TermOptionError } from "NextPress/taxonomies/termOptionValues";
import type { SelectOption } from "NextPress/components/input-controls/types";
import { menuNamesInBranch } from "./menus";
import {
  deleteRoute,
  findCanonicalRoute,
  findTaxonomyRootId,
  saveTargetRoute,
} from "./routes";
import { escapeLike, slugify, withSuffix } from "./slug";

// What the queries need of a registered taxonomy.
export type TaxonomyShape = Pick<RegisteredTaxonomy, "name">;

export type TermSortKey = "tree" | "title" | "slug";

export interface TermListing {
  id: number;
  parentId: number | null;
  title: string;
  slug: string;
  // 0 at the top level.
  depth: number;
}

export interface TermListQuery {
  taxonomyName: string;
  search?: string;
  sortKey?: TermSortKey;
  sortDirection?: "asc" | "desc";
  page?: number;
  perPage?: number;
}

// A term with its place in the tree.
export interface TermNode {
  id: number;
  taxonomy: string;
  parentId: number | null;
  title: string;
  slug: string;
  treePath: string;
  // The raw stored option values: see termOptionValuesFor for the declared ones.
  options: TermOptionValues;
}

export interface TermInput {
  title: string;
  // Empty takes the title's.
  slug: string;
  parentId: number | null;
  // Absent leaves the stored values as they are.
  options?: TermOptionValues;
}

export type TermWriteResult =
  | { error: string }
  | { id: number; menuNames: string[] };

const depth = sql<number>`nlevel(${terms.treePath}) - 1`.mapWith(Number);

export async function listTermsPaged(
  query: TermListQuery
): Promise<{ listings: TermListing[]; total: number }> {
  const perPage = Math.max(1, query.perPage ?? 20);
  const page = Math.max(1, query.page ?? 1);

  const filters = [eq(terms.taxonomy, query.taxonomyName)];
  if (query.search) {
    const escaped = escapeLike(query.search);
    filters.push(
      or(ilike(terms.title, `%${escaped}%`), ilike(terms.slug, `%${escaped}%`))!
    );
  }
  const where = and(...filters);

  const direction = query.sortDirection === "desc" ? desc : asc;
  const order =
    query.sortKey === "slug"
      ? [direction(terms.slug)]
      : query.sortKey === "title"
        ? [direction(terms.title), asc(terms.id)]
        : [direction(terms.treePath)];

  const listings = await db
    .select({
      id: terms.id,
      parentId: terms.parentId,
      title: terms.title,
      slug: terms.slug,
      depth,
    })
    .from(terms)
    .where(where)
    .orderBy(...order)
    .limit(perPage)
    .offset((page - 1) * perPage);

  const [counted] = await db.select({ value: count() }).from(terms).where(where);

  return { listings, total: counted?.value ?? 0 };
}

// A term as a multiselect option. `urlPath` is its route's url.
export type TermOption = SelectOption & { urlPath: string; depth: number };

export const TERM_OPTIONS_PER_PAGE = 15;

// The canonical url of each term that has a route, by term id. A term with no
// route yet (none was saved since its taxonomy became routed) is absent.
export async function termUrlPaths(
  taxonomy: Pick<RegisteredTaxonomy, "name">,
  termIds: number[],
  executor: DbExecutor = db
): Promise<Map<number, string>> {
  if (termIds.length === 0) return new Map();

  const found = await executor
    .select({ targetId: routes.targetId, urlPath: routes.urlPath })
    .from(routes)
    .where(
      and(
        eq(routes.targetType, taxonomyTargetType(taxonomy.name)),
        eq(routes.routeType, "canonical"),
        inArray(routes.targetId, termIds)
      )
    );

  return new Map(found.flatMap((route) => (route.targetId === null ? [] : [[route.targetId, route.urlPath] as const])));
}

// Each term with its canonical url, or the url its next save gives it.
export async function termOptions(
  taxonomy: Pick<RegisteredTaxonomy, "name" | "slug">,
  listings: (Pick<TermListing, "id" | "title" | "slug"> & { depth: number })[],
  executor: DbExecutor = db
): Promise<TermOption[]> {
  if (listings.length === 0) return [];

  const urls = await termUrlPaths(taxonomy, listings.map((listing) => listing.id), executor);

  return listings.map((listing) => ({
    value: String(listing.id),
    label: listing.title,
    urlPath: urls.get(listing.id) ?? `${taxonomy.slug}/${listing.slug}`,
    depth: listing.depth,
  }));
}

// The tree with depths, or the search results by title with none: a filtered
// list is not a tree.
export async function listTermOptions(
  taxonomy: Pick<RegisteredTaxonomy, "name" | "slug">,
  query: { search?: string; page: number }
): Promise<{ options: TermOption[]; hasMore: boolean }> {
  const search = query.search?.trim() || undefined;
  const { listings, total } = await listTermsPaged({
    taxonomyName: taxonomy.name,
    search,
    sortKey: search ? "title" : "tree",
    page: query.page,
    perPage: TERM_OPTIONS_PER_PAGE,
  });

  return {
    options: await termOptions(
      taxonomy,
      search ? listings.map((listing) => ({ ...listing, depth: 0 })) : listings
    ),
    hasMore: query.page * TERM_OPTIONS_PER_PAGE < total,
  };
}

// Every term in tree order, for the parent picker.
export async function listTermChoices(
  taxonomyName: string
): Promise<TermListing[]> {
  return db
    .select({
      id: terms.id,
      parentId: terms.parentId,
      title: terms.title,
      slug: terms.slug,
      depth,
    })
    .from(terms)
    .where(eq(terms.taxonomy, taxonomyName))
    .orderBy(asc(terms.treePath));
}

export async function findTerm(
  id: number,
  executor: DbExecutor = db
): Promise<TermNode | undefined> {
  const [term] = await executor
    .select({
      id: terms.id,
      taxonomy: terms.taxonomy,
      parentId: terms.parentId,
      title: terms.title,
      slug: terms.slug,
      treePath: terms.treePath,
      options: terms.termOptions,
    })
    .from(terms)
    .where(eq(terms.id, id));
  return term;
}

export interface TermParent {
  termId: number;
  termSlug: string;
  termTitle: string;
}

// The term's ancestors from the top of the tree down to its direct parent.
export async function listTermParents(term: Pick<TermNode, "id" | "treePath">): Promise<TermParent[]> {
  return db
    .select({ termId: terms.id, termSlug: terms.slug, termTitle: terms.title })
    .from(terms)
    .where(and(sql`${terms.treePath} @> ${term.treePath}::ltree`, sql`${terms.id} <> ${term.id}`))
    .orderBy(asc(terms.treePath));
}

// The stored options with the submitted ones merged in, or the reason a value
// was refused.
function withSubmittedOptions(
  taxonomyName: string,
  stored: TermOptionValues,
  submitted: TermOptionValues | undefined
): { error: string } | { options: TermOptionValues } {
  try {
    return { options: mergeTermOptions(taxonomyName, stored, submitted) };
  } catch (error) {
    if (error instanceof TermOptionError) return { error: error.message };
    throw error;
  }
}

// `desired` if free in the taxonomy, else the lowest free suffix (-2, -3, ...).
async function uniqueTermSlug(
  desired: string,
  taxonomyName: string,
  excludeId: number | undefined,
  executor: DbExecutor
): Promise<string> {
  const rows = await executor
    .select({ id: terms.id, slug: terms.slug })
    .from(terms)
    .where(
      and(
        eq(terms.taxonomy, taxonomyName),
        or(eq(terms.slug, desired), like(terms.slug, `${escapeLike(desired)}-%`))
      )
    );

  const taken = new Set(rows.filter((row) => row.id !== excludeId).map((row) => row.slug));
  if (!taken.has(desired)) return desired;

  for (let suffix = 2; ; suffix += 1) {
    const candidate = withSuffix(desired, suffix);
    if (!taken.has(candidate)) return candidate;
  }
}

// Checks shared by create and update. Returns the cleaned title and slug base.
function checkInput(
  input: TermInput
): { error: string } | { title: string; slug: string } {
  const title = input.title.trim();
  if (title === "") return { error: "An item needs a title." };

  const slug = slugify(input.slug.trim() === "" ? title : input.slug);
  if (slug === "") return { error: "The slug needs at least one letter or digit." };

  return { title, slug };
}

// A parent must be a term of the same taxonomy.
async function parentOf(
  taxonomyName: string,
  parentId: number | null,
  executor: DbExecutor
): Promise<TermNode | null | undefined> {
  if (parentId === null) return null;
  const parent = await findTerm(parentId, executor);
  return parent?.taxonomy === taxonomyName ? parent : undefined;
}

export async function createTerm(
  taxonomy: TaxonomyShape,
  input: TermInput,
  executor: DbExecutor = db
): Promise<TermWriteResult> {
  const checked = checkInput(input);
  if ("error" in checked) return checked;

  const merged = withSubmittedOptions(taxonomy.name, {}, input.options);
  if ("error" in merged) return merged;

  return executor.transaction(async (tx) => {
    if ((await parentOf(taxonomy.name, input.parentId, tx)) === undefined) {
      return { error: "The parent does not exist." };
    }

    const slug = await uniqueTermSlug(checked.slug, taxonomy.name, undefined, tx);
    const [row] = await tx
      .insert(terms)
      .values({
        taxonomy: taxonomy.name,
        parentId: input.parentId,
        title: checked.title,
        slug,
        termOptions: merged.options,
      })
      .returning({ id: terms.id });

    const { routeId } = await saveTargetRoute(
      await termRouteParentId(taxonomy.name, input.parentId, tx),
      slug,
      taxonomyTargetType(taxonomy.name),
      row.id,
      checked.title,
      true,
      tx
    );
    await tx.update(terms).set({ routeId }).where(eq(terms.id, row.id));

    return { id: row.id, menuNames: [] };
  });
}

// A term's url sits under its parent term's, or under the taxonomy root at the top level.
async function termRouteParentId(
  taxonomyName: string,
  parentId: number | null,
  executor: DbExecutor
): Promise<number> {
  if (parentId === null) return findTaxonomyRootId(taxonomyName, executor);

  const route = await findCanonicalRoute(taxonomyTargetType(taxonomyName), parentId, executor);
  if (!route) throw new Error(`[nextpress] term ${parentId} has no route`);
  return route.id;
}

// Locks the term's subtree and the new parent, as lockBranch does for
// routes, so a concurrent move of any of them waits.
async function lockSubtree(
  id: number,
  parentId: number | null,
  executor: DbExecutor
): Promise<void> {
  await executor.execute(sql`
    select id from terms
    where tree_path <@ (select tree_path from terms where id = ${id})
      or id = ${parentId}::int
    order by id
    for update
  `);
}

export async function updateTerm(
  taxonomy: TaxonomyShape,
  id: number,
  input: TermInput,
  executor: DbExecutor = db
): Promise<TermWriteResult> {
  const checked = checkInput(input);
  if ("error" in checked) return checked;

  return executor.transaction(async (tx) => {
    await lockSubtree(id, input.parentId, tx);

    const current = await findTerm(id, tx);
    if (current?.taxonomy !== taxonomy.name) return { error: "The item does not exist." };

    const parent = await parentOf(taxonomy.name, input.parentId, tx);
    if (parent === undefined) return { error: "The parent does not exist." };
    if (parent && `${parent.treePath}.`.startsWith(`${current.treePath}.`)) {
      return { error: "An item cannot move under itself or its own children." };
    }

    if (current.parentId !== input.parentId) {
      const parentPath = parent?.treePath ?? "";
      await tx.execute(sql`
        update terms
        set tree_path = ${parentPath}::ltree || subpath(tree_path, nlevel(${current.treePath}::ltree) - 1)
        where tree_path <@ ${current.treePath}::ltree
      `);
    }

    const merged = withSubmittedOptions(taxonomy.name, current.options, input.options);
    if ("error" in merged) return merged;

    const slug = await uniqueTermSlug(checked.slug, taxonomy.name, id, tx);
    await tx
      .update(terms)
      .set({
        parentId: input.parentId,
        title: checked.title,
        slug,
        termOptions: merged.options,
        updatedAt: new Date(),
      })
      .where(eq(terms.id, id));

    const { routeId, menuNames } = await saveTargetRoute(
      await termRouteParentId(taxonomy.name, input.parentId, tx),
      slug,
      taxonomyTargetType(taxonomy.name),
      id,
      checked.title,
      true,
      tx
    );
    await tx.update(terms).set({ routeId }).where(eq(terms.id, id));

    return { id, menuNames };
  });
}

// The children move up to the deleted term's parent. `createRedirectRoute` decides if
// their old urls redirect; the term's own url never does. The returned menu names are
// for the caller to invalidate after commit.
export async function deleteTerm(
  taxonomy: TaxonomyShape,
  id: number,
  createRedirectRoute: boolean,
  executor: DbExecutor = db
): Promise<TermWriteResult> {
  return executor.transaction(async (tx) => {
    await lockSubtree(id, null, tx);

    const current = await findTerm(id, tx);
    if (current?.taxonomy !== taxonomy.name) return { error: "The item does not exist." };

    const parent = current.parentId === null ? null : await findTerm(current.parentId, tx);
    await tx.execute(sql`
      update terms
      set tree_path = ${parent?.treePath ?? ""}::ltree || subpath(tree_path, nlevel(${current.treePath}::ltree)),
        parent_id = case when parent_id = ${id} then ${current.parentId}::int else parent_id end
      where tree_path <@ ${current.treePath}::ltree and id <> ${id}
    `);

    let menuNames: string[] = [];
    const route = await findCanonicalRoute(taxonomyTargetType(taxonomy.name), id, tx);
    if (route) {
      menuNames = await menuNamesInBranch(route.id, tx);
      await deleteRoute(route.id, route.refId, createRedirectRoute, tx);
    }

    await tx.delete(terms).where(eq(terms.id, id));
    return { id, menuNames };
  });
}
