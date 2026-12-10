import type { NextpressMenuItem } from "./buildMenuTree";
import { loadMenuTree } from "./menuCache";
import { resolveMenuTree } from "./resolveMenuTree";
import { addCdnTag } from "NextPress/cdn/cdnTags";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Tags the page also when the menu does not exist, so creating it purges the page.
export async function getMenu(menuName: string): Promise<NextpressMenuItem[]> {
  addCdnTag("menu", menuName);
  return resolveMenuTree(await loadMenuTree(menuName), (name) =>
    nextpressRegistries.functionalMenuItems.get(name)
  );
}
