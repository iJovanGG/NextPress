import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type DbExecutor } from "../client";
import { menuItems, type MenuItemType } from "../schema/menus";
import { routes } from "../schema/routes";
import { siteOptions } from "../schema/siteOptions";
import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import {
  PRIMARY_MENU,
  menuNameError,
  parseStoredMenuNames,
} from "NextPress/menus/menuNames";

export const MENU_ROUTES_PER_PAGE = 50;

export interface MenuRoute {
  routeId: number;
  label: string | null;
  urlPath: string;
}

// One page of canonical routes whose own or fallback target type is active, with the active url.
// A root (no target id) comes first, then the newest.
export async function listMenuRoutesPage(
  activeTargetTypes: string[],
  page: number
): Promise<MenuRoute[]> {
  if (activeTargetTypes.length === 0) return [];

  const fallback = alias(routes, "fallback");
  const ownActive = inArray(routes.targetType, activeTargetTypes);
  return db
    .select({
      routeId: routes.id,
      label: routes.label,
      urlPath: sql<string>`case when ${ownActive} then ${routes.urlPath} else ${fallback.urlPath} end`,
    })
    .from(routes)
    .leftJoin(fallback, eq(fallback.id, routes.fallbackId))
    .where(
      and(
        eq(routes.routeType, "canonical"),
        or(ownActive, inArray(fallback.targetType, activeTargetTypes))
      )
    )
    .orderBy(sql`${routes.targetId} is null desc`, desc(routes.updatedAt), desc(routes.id))
    .limit(MENU_ROUTES_PER_PAGE)
    .offset((Math.max(1, page) - 1) * MENU_ROUTES_PER_PAGE);
}

export interface StoredMenuItem {
  id: number;
  parentId: number | null;
  position: number;
  label: string;
  menuItemType: MenuItemType;
  routeId: number | null;
  // Null when the item has no route, or its route was deleted.
  urlPath: string | null;
  targetType: string | null;
  fallbackUrlPath: string | null;
  fallbackTargetType: string | null;
  functionalMenuItemName: string | null;
  customUrl: string | null;
  openInNewTab: boolean;
}

export async function listMenuItems(
  menuName: string
): Promise<StoredMenuItem[]> {
  const fallback = alias(routes, "fallback");
  return db
    .select({
      id: menuItems.id,
      parentId: menuItems.parentId,
      position: menuItems.position,
      label: menuItems.label,
      menuItemType: menuItems.menuItemType,
      routeId: menuItems.routeId,
      urlPath: routes.urlPath,
      targetType: routes.targetType,
      fallbackUrlPath: fallback.urlPath,
      fallbackTargetType: fallback.targetType,
      functionalMenuItemName: menuItems.functionalMenuItemName,
      customUrl: menuItems.customUrl,
      openInNewTab: menuItems.openInNewTab,
    })
    .from(menuItems)
    .leftJoin(routes, eq(menuItems.routeId, routes.id))
    .leftJoin(fallback, eq(fallback.id, routes.fallbackId))
    .where(eq(menuItems.menuName, menuName))
    .orderBy(asc(menuItems.position), asc(menuItems.id));
}

// A functional item has a functionName, a custom item a customUrl, and a route
// item neither.
export interface MenuItemInput {
  label: string;
  routeId: number | null;
  functionName: string | null;
  customUrl: string | null;
  openInNewTab: boolean;
  children: MenuItemInput[];
}

function menuItemTypeOf(item: MenuItemInput): MenuItemType {
  if (item.functionName !== null) return "functional";
  if (item.customUrl !== null) return "customUrl";
  return "route";
}

// Inserted one level at a time, since a child needs its parent's new id. A
// level's items are told apart by (parentId, position), which is unique in it.
export async function replaceMenu(
  menuName: string,
  tree: MenuItemInput[],
  executor: DbExecutor = db
): Promise<void> {
  await executor.transaction(async (tx) => {
    await deleteMenuItems(menuName, tx);

    let level = tree.map((item, position) => ({
      item,
      parentId: null as number | null,
      position,
    }));

    while (level.length > 0) {
      const inserted = await tx
        .insert(menuItems)
        .values(
          level.map(({ item, parentId, position }) => ({
            menuName,
            parentId,
            position,
            label: item.label,
            menuItemType: menuItemTypeOf(item),
            routeId: item.routeId,
            functionalMenuItemName: item.functionName,
            customUrl: item.customUrl,
            openInNewTab: item.openInNewTab,
          }))
        )
        .returning({
          id: menuItems.id,
          parentId: menuItems.parentId,
          position: menuItems.position,
        });

      const idOf = new Map(
        inserted.map((row) => [`${row.parentId}:${row.position}`, row.id])
      );

      level = level.flatMap(({ item, parentId, position }) => {
        const id = idOf.get(`${parentId}:${position}`)!;
        return item.children.map((child, childPosition) => ({
          item: child,
          parentId: id as number | null,
          position: childPosition,
        }));
      });
    }
  });
}

// Deletes the items that link to the route, with their sub-items, and returns their menus.
export async function deleteRouteMenuItems(
  routeId: number,
  executor: DbExecutor = db
): Promise<string[]> {
  const deleted = await executor
    .delete(menuItems)
    .where(eq(menuItems.routeId, routeId))
    .returning({ menuName: menuItems.menuName });
  return [...new Set(deleted.map((item) => item.menuName))];
}

// The menus that link to the route or to a route under it, which a move or delete of the
// route changes. Read before the write, inside its transaction: once deleteRoute commits,
// route_id is already null.
export async function menuNamesInBranch(
  routeId: number,
  executor: DbExecutor = db
): Promise<string[]> {
  const rows = await executor
    .selectDistinct({ menuName: menuItems.menuName })
    .from(menuItems)
    .innerJoin(routes, eq(routes.id, menuItems.routeId))
    .where(sql`${routes.treePath} <@ (select tree_path from routes where id = ${routeId})`);

  return rows.map((row) => row.menuName);
}

// The functional names a menu holds now, so a save can keep one whose addon
// is inactive.
export async function storedFunctionalNames(menuName: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ name: menuItems.functionalMenuItemName })
    .from(menuItems)
    .where(
      and(eq(menuItems.menuName, menuName), eq(menuItems.menuItemType, "functional"))
    );

  return rows.flatMap((row) => (row.name === null ? [] : [row.name]));
}

export async function deleteMenuItems(
  menuName: string,
  executor: DbExecutor = db
): Promise<void> {
  await executor.delete(menuItems).where(eq(menuItems.menuName, menuName));
}

async function storedMenuNames(executor: DbExecutor): Promise<string[]> {
  const [row] = await executor
    .select({ value: siteOptions.value })
    .from(siteOptions)
    .where(eq(siteOptions.key, SiteOptionKeys.MenuNames))
    .for("update");

  return parseStoredMenuNames(row?.value);
}

async function writeMenuNames(
  names: string[],
  executor: DbExecutor
): Promise<void> {
  const now = new Date();

  await executor
    .insert(siteOptions)
    .values({ key: SiteOptionKeys.MenuNames, value: names, updatedAt: now })
    .onConflictDoUpdate({
      target: siteOptions.key,
      set: { value: sql`excluded.value`, updatedAt: now },
    });
}

export async function listMenuNames(): Promise<string[]> {
  const [row] = await db
    .select({ value: siteOptions.value })
    .from(siteOptions)
    .where(eq(siteOptions.key, SiteOptionKeys.MenuNames));

  return [PRIMARY_MENU, ...parseStoredMenuNames(row?.value)];
}

export async function addMenuName(
  rawName: string
): Promise<{ error: string } | { name: string }> {
  const name = rawName.trim();

  return db.transaction(async (tx) => {
    const stored = await storedMenuNames(tx);
    const error = menuNameError(name, [PRIMARY_MENU, ...stored]);
    if (error) return { error };

    await writeMenuNames([...stored, name], tx);
    return { name };
  });
}

export async function removeMenuName(name: string, executor: DbExecutor = db): Promise<void> {
  if (name === PRIMARY_MENU) {
    throw new Error(`[nextpress] the "${PRIMARY_MENU}" menu cannot be deleted`);
  }

  await executor.transaction(async (tx) => {
    const stored = await storedMenuNames(tx);
    await deleteMenuItems(name, tx);
    await writeMenuNames(
      stored.filter((storedName) => storedName !== name),
      tx
    );
  });
}
