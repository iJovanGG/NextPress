import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type DbExecutor } from "../client";
import { pages } from "../schema/pages";
import { routes, type RouteType } from "../schema/routes";
import {
  pageTargetType,
  pageTaxPrefix,
  pageTypeRootTargetType,
  taxonomyRootTargetType,
} from "NextPress/routing/routeTypes";
import { purgeMenus } from "NextPress/menus/menuCache";
import { recordMenuInvalidation } from "NextPress/menus/menuInvalidationNotify";
import { deleteRouteMenuItems, menuNamesInBranch } from "./menus";

// One matched route. A `redirect` row carries `redirectPath`, the current url
// of the canonical row it refers to; a `canonical` row carries `targetId` for
// a page, null for a type root, and its fallback row's type and url if any.
export interface RouteMatch {
  id: number;
  refId: number | null;
  slug: string;
  routeType: RouteType;
  targetType: string;
  targetId: number | null;
  redirectPath: string | null;
  fallbackTargetType: string | null;
  fallbackPath: string | null;
  updatedAt: Date;
}

// `target_id` is nullable (a type root has none), so matching it takes `is
// null` rather than `=`.
function sameTarget(targetType: string, targetId: number | null): SQL {
  return targetId === null
    ? and(eq(routes.targetType, targetType), isNull(routes.targetId))!
    : and(eq(routes.targetType, targetType), eq(routes.targetId, targetId))!;
}

export async function addRoute(
  refId: number | null,
  slug: string,
  targetType: string,
  targetId: number | null,
  executor: DbExecutor = db,
): Promise<number> {
  const [row] = await executor
    .insert(routes)
    .values({ refId, slug, targetType, targetId })
    .returning({ id: routes.id });

  return row.id;
}

// A target's one live row, if it has one.
export async function findCanonicalRoute(
  targetType: string,
  targetId: number | null,
  executor: DbExecutor = db,
) {
  const [row] = await executor
    .select()
    .from(routes)
    .where(
      and(sameTarget(targetType, targetId), eq(routes.routeType, "canonical")),
    );
  return row;
}

// A page's canonical row, under its type root or under a term.
export async function findPageRoute(
  pageType: string,
  pageId: number,
  executor: DbExecutor = db,
) {
  const [row] = await executor
    .select()
    .from(routes)
    .where(
      and(
        eq(routes.targetId, pageId),
        eq(routes.routeType, "canonical"),
        sql`(${routes.targetType} = ${pageTargetType(pageType)}
          or starts_with(${routes.targetType}, ${pageTaxPrefix(pageType)}))`,
      ),
    );
  return row;
}

// The url of each page's canonical route, keyed by page id. A page with no route is absent.
export async function pageCanonicalUrls(
  entries: { id: number; pageType: string }[],
  executor: DbExecutor = db,
): Promise<Map<number, string>> {
  if (entries.length === 0) return new Map();

  const found = await executor
    .select({ targetId: routes.targetId, targetType: routes.targetType, urlPath: routes.urlPath })
    .from(routes)
    .where(
      and(
        eq(routes.routeType, "canonical"),
        inArray(routes.targetId, entries.map((entry) => entry.id)),
      ),
    );

  const urls = new Map<number, string>();
  for (const entry of entries) {
    const route = found.find(
      (row) =>
        row.targetId === entry.id &&
        (row.targetType === pageTargetType(entry.pageType) ||
          row.targetType.startsWith(pageTaxPrefix(entry.pageType))),
    );
    if (route) urls.set(entry.id, route.urlPath);
  }
  return urls;
}

// moveRoute and deleteRoute report a missing route, or a new parent that is
// missing or inside the moved subtree, by returning `refused` or no row.
async function throwIfRefused(
  statement: Promise<{ refused: boolean }[]>,
  message: string,
): Promise<void> {
  const [row] = await statement;
  if (!row || row.refused) throw new Error(`[nextpress] ${message}`);
}

// Locks the route's subtree and the new parent, so a concurrent move of any of
// them waits for this transaction. It must be its own statement: the move that
// follows then reads every row after the lock, not from an earlier snapshot.
async function lockBranch(
  routeId: number,
  parentId: number | null,
  executor: DbExecutor,
): Promise<void> {
  await executor.execute(sql`
    select id from routes
    where (route_type <> 'redirect'
        and tree_path <@ (select tree_path from routes where id = ${routeId}))
      or id = ${parentId}::int
    order by id
    for update
  `);
}

// Gives a canonical or fallback route a new parent, slug and target type, and
// moves every url under it, in one statement. Older redirects refer to rows,
// not urls, so they follow untouched; only one landing on its own row's new
// url is deleted (a -> b -> a). The others take the row's new target type. A
// moved fallback row leaves no redirect. The sub-statements of a WITH run in no
// guaranteed order, so `moved` reads `cleared` to run after it.
export async function moveRoute(
  routeId: number,
  parentId: number | null,
  slug: string,
  targetType: string,
  label: string | null,
  createRedirectRoute: boolean,
  executor: DbExecutor = db,
): Promise<void> {
  await executor.transaction(async (tx) => {
    await lockBranch(routeId, parentId, tx);
    await throwIfRefused(
      tx.execute<{ refused: boolean }>(sql`
        with target as (
          select r.url_path as old_url, r.tree_path as old_tree,
            coalesce(p.url_path || '/', '') || ${slug}::text as new_url,
            coalesce(p.tree_path, ''::ltree) as parent_tree,
            r.ref_id is not distinct from ${parentId}::int as same_parent,
            ${parentId}::int is not null and (p.id is null or p.tree_path <@ r.tree_path) as refused
          from routes r
          left join routes p on p.id = ${parentId}::int and p.route_type = 'canonical'
          where r.id = ${routeId} and r.route_type <> 'redirect'
        ),
        branch as (
          select r.id, r.slug, r.label, r.route_type, r.target_id, r.url_path as old_url,
            t.new_url || substring(r.url_path from length(t.old_url) + 1) as new_url,
            case when t.same_parent then r.tree_path
              else t.parent_tree || subpath(r.tree_path, nlevel(t.old_tree) - 1) end as new_tree
          from routes r, target t
          where r.tree_path <@ t.old_tree and r.route_type <> 'redirect' and not t.refused
        ),
        cleared as (
          delete from routes r
          using branch b
          where r.ref_id = b.id and r.url_path = b.new_url and r.route_type = 'redirect'
          returning r.id
        ),
        moved as (
          update routes r
          set url_path = b.new_url, tree_path = b.new_tree,
            ref_id = case when r.id = ${routeId} then ${parentId}::int else r.ref_id end,
            slug = case when r.id = ${routeId} then ${slug}::text else r.slug end,
            target_type = case when r.id = ${routeId} then ${targetType}::text else r.target_type end,
            label = case when r.id = ${routeId} then ${label}::text else r.label end
          from branch b
          where r.id = b.id and (select count(*) from cleared) >= 0
          returning b.id, b.slug, b.label, b.route_type, r.target_type, b.target_id, b.old_url
        ),
        redirected as (
          insert into routes (ref_id, slug, label, target_type, target_id, route_type, url_path, tree_path)
          select id, slug, label, target_type, target_id, 'redirect', old_url, '0'
          from moved
          where ${createRedirectRoute}::boolean and route_type <> 'fallback'
        ),
        -- Skips the redirect cleared deletes: one row changed twice in one
        -- statement keeps only one of the changes.
        retyped as (
          update routes r
          set target_type = ${targetType}::text
          from target t
          where r.ref_id = ${routeId} and r.route_type = 'redirect'
            and r.url_path <> t.new_url and r.target_type <> ${targetType}::text
            and not t.refused
        )
        select refused from target
      `),
      `route ${routeId} cannot move under ${parentId}`,
    );
  });
}

// Moves a canonical route's children under `newParentId` (null is the root), then deletes
// the route, its fallback, its redirects and the menu items that link to it, with their sub-items.
export async function deleteRoute(
  routeId: number,
  newParentId: number | null,
  createRedirectRoute: boolean,
  executor: DbExecutor = db,
): Promise<void> {
  await executor.transaction(async (tx) => {
    await lockBranch(routeId, newParentId, tx);
    await deleteRouteMenuItems(routeId, tx);
    await throwIfRefused(
      tx.execute<{ refused: boolean }>(sql`
        with target as (
          select r.url_path as old_url, r.tree_path as old_tree,
            coalesce(p.url_path || '/', '') as new_prefix,
            coalesce(p.tree_path, ''::ltree) as parent_tree, r.fallback_id,
            ${newParentId}::int is not null and (p.id is null or p.tree_path <@ r.tree_path) as refused
          from routes r
          left join routes p on p.id = ${newParentId}::int and p.route_type = 'canonical'
          where r.id = ${routeId} and r.route_type = 'canonical'
        ),
        branch as (
          select r.id, r.slug, r.label, r.route_type, r.target_type, r.target_id, r.url_path as old_url,
            t.new_prefix || substring(r.url_path from length(t.old_url) + 2) as new_url,
            t.parent_tree || subpath(r.tree_path, nlevel(t.old_tree)) as new_tree
          from routes r, target t
          where r.tree_path <@ t.old_tree and r.id <> ${routeId}
            and r.route_type <> 'redirect' and not t.refused
        ),
        cleared as (
          delete from routes r
          using branch b
          where r.ref_id = b.id and r.url_path = b.new_url and r.route_type = 'redirect'
          returning r.id
        ),
        moved as (
          update routes r
          set url_path = b.new_url, tree_path = b.new_tree,
            ref_id = case when r.ref_id = ${routeId} then ${newParentId}::int else r.ref_id end
          from branch b
          where r.id = b.id and (select count(*) from cleared) >= 0
          returning b.id, b.slug, b.label, b.route_type, b.target_type, b.target_id, b.old_url
        ),
        redirected as (
          insert into routes (ref_id, slug, label, target_type, target_id, route_type, url_path, tree_path)
          select id, slug, label, target_type, target_id, 'redirect', old_url, '0'
          from moved
          where ${createRedirectRoute}::boolean and route_type <> 'fallback'
        ),
        dropped as (
          delete from routes r
          using target t
          where not t.refused
            and (r.id = ${routeId} or r.id = t.fallback_id
              or (r.ref_id = ${routeId} and r.route_type = 'redirect'))
          returning r.url_path, r.route_type, r.updated_at
        ),
        -- A redirect just dropped may have been the newest on its url (see
        -- rankRouteMatches), so any older redirect left behind on that same
        -- url would start serving traffic again. Those are stale on purpose:
        -- drop them too, rather than let one revive.
        outdated as (
          delete from routes r
          using dropped d
          where r.route_type = 'redirect' and d.route_type = 'redirect'
            and r.url_path = d.url_path and r.updated_at < d.updated_at
        )
        select refused from target
      `),
      `route ${routeId} cannot be deleted into ${newParentId}`,
    );
  });
}

// Inserts a target's route, or moves the one it has. A target keeps one
// canonical row, so a renamed page keeps its row and every url under it.
// Returns the route's id, and the menus that link to a moved route, for the
// caller to invalidate after commit.
export async function saveTargetRoute(
  parentId: number | null,
  slug: string,
  targetType: string,
  targetId: number | null,
  label: string | null,
  createRedirectRoute: boolean,
  executor: DbExecutor = db,
): Promise<{ routeId: number; menuNames: string[] }> {
  const existing = await findCanonicalRoute(targetType, targetId, executor);

  if (!existing) {
    const [row] = await executor
      .insert(routes)
      .values({ refId: parentId, slug, targetType, targetId, label })
      .returning({ id: routes.id });
    return { routeId: row.id, menuNames: [] };
  }

  if (existing.refId !== parentId || existing.slug !== slug) {
    const menuNames = await menuNamesInBranch(existing.id, executor);
    await moveRoute(
      existing.id,
      parentId,
      slug,
      targetType,
      label,
      createRedirectRoute,
      executor,
    );
    return { routeId: existing.id, menuNames };
  }

  if (existing.label !== label) {
    await executor
      .update(routes)
      .set({ label })
      .where(eq(routes.id, existing.id));
  }
  return { routeId: existing.id, menuNames: [] };
}

// Where a page's url hangs, and its target type there.
export interface PageRouteParent {
  parentId: number | null;
  targetType: string;
}

export interface SavedPageRoute {
  // The menus that link to the page's route, when a url of it changed.
  menuNames: string[];
  // Every url the save may have changed, before and after, to revalidate.
  urls: string[];
}

// The page's current urls: its canonical row's and its fallback row's.
export async function pageRouteUrls(
  pageType: string,
  pageId: number,
  executor: DbExecutor = db,
): Promise<string[]> {
  const route = await findPageRoute(pageType, pageId, executor);
  if (!route) return [];
  if (route.fallbackId === null) return [route.urlPath];

  const [fallback] = await executor
    .select({ urlPath: routes.urlPath })
    .from(routes)
    .where(eq(routes.id, route.fallbackId));
  return fallback ? [route.urlPath, fallback.urlPath] : [route.urlPath];
}

// Inserts a page's canonical row, or moves the one it has in place, with a
// redirect from the old url. With a `fallback`, the page's fallback row is
// inserted or moved there with no redirect; without one, it is deleted and the
// canonical row's redirects stay.
export async function savePageRoute(
  pageType: string,
  pageId: number,
  slug: string,
  label: string,
  canonical: PageRouteParent,
  fallback: PageRouteParent | null,
  createRedirectRoute: boolean,
  executor: DbExecutor = db,
): Promise<SavedPageRoute> {
  const urlsBefore = await pageRouteUrls(pageType, pageId, executor);
  const existing = await findPageRoute(pageType, pageId, executor);

  let routeId: number;
  let urlChanged = false;
  if (!existing) {
    routeId = await insertRoute(canonical, "canonical", pageId, slug, label, executor);
  } else {
    routeId = existing.id;
    urlChanged =
      existing.refId !== canonical.parentId ||
      existing.slug !== slug ||
      existing.targetType !== canonical.targetType;
    if (urlChanged) {
      await moveRoute(
        routeId,
        canonical.parentId,
        slug,
        canonical.targetType,
        label,
        createRedirectRoute,
        executor,
      );
    } else if (existing.label !== label) {
      await setRouteLabel(routeId, label, executor);
    }
  }

  const fallbackId = existing?.fallbackId ?? null;
  if (fallback === null) {
    if (fallbackId !== null) {
      // fallback_id is set null by its foreign key.
      await executor.delete(routes).where(eq(routes.id, fallbackId));
      urlChanged = true;
    }
  } else if (fallbackId === null) {
    const id = await insertRoute(fallback, "fallback", pageId, slug, label, executor);
    await executor.update(routes).set({ fallbackId: id }).where(eq(routes.id, routeId));
    urlChanged = true;
  } else {
    const [row] = await executor.select().from(routes).where(eq(routes.id, fallbackId));
    const fallbackChanged =
      row.refId !== fallback.parentId ||
      row.slug !== slug ||
      row.targetType !== fallback.targetType;
    if (fallbackChanged) {
      await moveRoute(
        fallbackId,
        fallback.parentId,
        slug,
        fallback.targetType,
        label,
        false,
        executor,
      );
    } else if (row.label !== label) {
      await setRouteLabel(fallbackId, label, executor);
    }
    urlChanged ||= fallbackChanged;
  }

  await executor.update(pages).set({ routeId }).where(eq(pages.id, pageId));

  const menuNames =
    existing && urlChanged ? await menuNamesInBranch(routeId, executor) : [];
  const urlsAfter = await pageRouteUrls(pageType, pageId, executor);
  return { menuNames, urls: [...new Set([...urlsBefore, ...urlsAfter])] };
}

async function setRouteLabel(
  routeId: number,
  label: string,
  executor: DbExecutor,
): Promise<void> {
  await executor.update(routes).set({ label }).where(eq(routes.id, routeId));
}

async function insertRoute(
  parent: PageRouteParent,
  routeType: RouteType,
  targetId: number,
  slug: string,
  label: string,
  executor: DbExecutor,
): Promise<number> {
  const [row] = await executor
    .insert(routes)
    .values({
      refId: parent.parentId,
      slug,
      routeType,
      targetType: parent.targetType,
      targetId,
      label,
    })
    .returning({ id: routes.id });
  return row.id;
}

async function saveRootRouteIn(
  tx: DbExecutor,
  slug: string,
  targetType: string,
  label: string | null,
): Promise<string[]> {
  const { menuNames } = await saveTargetRoute(null, slug, targetType, null, label, true, tx);
  await recordMenuInvalidation(tx, menuNames);
  return menuNames;
}

// The menu event commits with the route move; the local purge waits for it.
// With an `executor` the caller's transaction commits it, so the caller purges the
// returned menus after its commit; without one this commits and purges.
async function saveRootRoute(
  slug: string,
  targetType: string,
  label: string | null,
  executor?: DbExecutor,
): Promise<string[]> {
  if (executor) return saveRootRouteIn(executor, slug, targetType, label);

  const menuNames = await db.transaction((tx) => saveRootRouteIn(tx, slug, targetType, label));
  purgeMenus(menuNames);
  return menuNames;
}

// A type has one root, found by its target type rather than its slug, so a
// manifest that changes the slug moves every url of the type and redirects it.
export async function addPageTypeRoute(
  pageTypeSlug: string,
  pageTypeName: string,
  label: string | null,
  executor?: DbExecutor,
): Promise<string[]> {
  return saveRootRoute(pageTypeSlug, pageTypeRootTargetType(pageTypeName), label, executor);
}

// A taxonomy's root, the parent of every term route. Same as
// addPageTypeRoute: a changed slug moves every term url and redirects it.
export async function addTaxonomyRoute(
  taxonomySlug: string,
  taxonomyName: string,
  label: string | null,
  executor?: DbExecutor,
): Promise<string[]> {
  return saveRootRoute(taxonomySlug, taxonomyRootTargetType(taxonomyName), label, executor);
}

// Created by addTaxonomyRoute when the taxonomy registers.
export async function findTaxonomyRootId(
  taxonomyName: string,
  executor: DbExecutor = db,
): Promise<number> {
  const root = await findCanonicalRoute(taxonomyRootTargetType(taxonomyName), null, executor);

  if (!root) {
    throw new Error(`[nextpress] taxonomy "${taxonomyName}" has no root route`);
  }

  return root.id;
}

// Created by addPageTypeRoute when the type registers, so a missing one means
// the type never did.
export async function findPageTypeRootId(
  pageTypeName: string,
  executor: DbExecutor = db,
): Promise<number> {
  const root = await findCanonicalRoute(
    pageTypeRootTargetType(pageTypeName),
    null,
    executor,
  );

  if (!root) {
    throw new Error(
      `[nextpress] page type "${pageTypeName}" has no root route`,
    );
  }

  return root.id;
}

// The single url this segment path resolves to, plus old urls that now
// redirect. 
export async function lookupRoute(segments: string[]): Promise<RouteMatch[]> {
  if (segments.length === 0) return [];

  const canonical = alias(routes, "canonical");
  const fallback = alias(routes, "fallback");
  return db
    .select({
      id: routes.id,
      refId: routes.refId,
      slug: routes.slug,
      routeType: routes.routeType,
      targetType: routes.targetType,
      targetId: routes.targetId,
      redirectPath: canonical.urlPath,
      fallbackTargetType: fallback.targetType,
      fallbackPath: fallback.urlPath,
      updatedAt: routes.updatedAt,
    })
    .from(routes)
    .leftJoin(
      canonical,
      and(eq(routes.routeType, "redirect"), eq(canonical.id, routes.refId)),
    )
    .leftJoin(fallback, eq(fallback.id, routes.fallbackId))
    .where(eq(routes.urlPath, segments.join("/")));
}
