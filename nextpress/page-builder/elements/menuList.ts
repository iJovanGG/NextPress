import type { CoreDataLoader } from "NextPress/page-builder/registry/types";
import type { NextpressMenuItem } from "NextPress/menus/buildMenuTree";

// The menu select takes its options from the stored menu names, through the options loader.
export const MENU_NAMES_SOURCE = "core:menuNames";

const DEFAULT_MENU = "primary";

// Imported here, not at the top: the database client throws at import without a connection string.
export const loadMenuListData: CoreDataLoader = async ({ settings }): Promise<NextpressMenuItem[]> => {
  const { getMenu } = await import("NextPress/menus/getMenu");
  const name = typeof settings.menu === "string" && settings.menu !== "" ? settings.menu : DEFAULT_MENU;
  return getMenu(name);
};
