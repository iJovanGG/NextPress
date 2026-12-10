"use server";

import { revalidatePath } from "next/cache";
import {
  addMenuName,
  listMenuNames,
  removeMenuName,
  replaceMenu,
  storedFunctionalNames,
  type MenuRoute,
} from "NextPress/db/queries/menus";
import { canCurrentUserManageMenus } from "NextPress/guards/sectionGuards";
import { db } from "NextPress/db/client";
import { purgeMenus } from "NextPress/menus/menuCache";
import { purgeCdnMenus } from "NextPress/cdn/cdnTags";
import { recordMenuInvalidation } from "NextPress/menus/menuInvalidationNotify";
import { PRIMARY_MENU } from "NextPress/menus/menuNames";
import { listGroupRoutesPage, menuRouteGroups } from "NextPress/menus/menuRouteGroups";
import { parseMenuTree } from "NextPress/menus/parseMenuTree";
import type { MenuActionResult } from "./menuEditorTypes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Drizzle wraps the driver error, so the SQLSTATE code is found on the cause
// chain (23503 = foreign_key_violation).
function isForeignKeyViolation(error: unknown): boolean {
  for (let current = error; current; current = (current as { cause?: unknown }).cause) {
    if ((current as { code?: string }).code === "23503") return true;
  }
  return false;
}

// Checked against the declared groups, so a client cannot ask for an arbitrary
// target type.
export async function fetchMenuRoutes(
  groupKey: string,
  page: number
): Promise<{ routes: MenuRoute[]; hasMore: boolean }> {
  if (!(await canCurrentUserManageMenus())) return { routes: [], hasMore: false };

  const group = menuRouteGroups().find((candidate) => candidate.key === groupKey);
  if (!group) return { routes: [], hasMore: false };

  return listGroupRoutesPage(group, page);
}

export async function saveMenu(
  menuName: string,
  tree: unknown
): Promise<MenuActionResult> {
  if (!(await canCurrentUserManageMenus())) return { error: "Not allowed." };

  if (!(await listMenuNames()).includes(menuName)) {
    return { error: "This menu no longer exists." };
  }

  const knownFunctionNames = new Set([
    ...nextpressRegistries.functionalMenuItems.values().map((item) => item.name),
    ...(await storedFunctionalNames(menuName)),
  ]);
  const parsed = parseMenuTree(tree, knownFunctionNames);
  if ("error" in parsed) return parsed;

  try {
    await db.transaction(async (tx) => {
      await replaceMenu(menuName, parsed.tree, tx);
      await recordMenuInvalidation(tx, [menuName]);
    });
  } catch (error) {
    // A route deleted after the editor loaded it.
    if (isForeignKeyViolation(error)) {
      return { error: "A page in this menu was deleted. Reload and try again." };
    }
    throw error;
  }

  purgeMenus([menuName]);
  await purgeCdnMenus([menuName]);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function createMenu(
  name: string
): Promise<{ name: string } | { error: string }> {
  if (!(await canCurrentUserManageMenus())) return { error: "Not allowed." };

  const added = await addMenuName(name);
  if ("name" in added) await purgeCdnMenus([added.name]);
  return added;
}

export async function deleteMenu(menuName: string): Promise<MenuActionResult> {
  if (!(await canCurrentUserManageMenus())) return { error: "Not allowed." };
  if (menuName === PRIMARY_MENU) {
    return { error: `The "${PRIMARY_MENU}" menu cannot be deleted.` };
  }

  await db.transaction(async (tx) => {
    await removeMenuName(menuName, tx);
    await recordMenuInvalidation(tx, [menuName]);
  });

  purgeMenus([menuName]);
  await purgeCdnMenus([menuName]);
  revalidatePath("/", "layout");
  return { ok: true };
}
