import type { NextpressMenuItem } from "./buildMenuTree";
import { loadMenuTree } from "./menuCache";
import { resolveMenuTree } from "./resolveMenuTree";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

export async function getMenu(menuName: string): Promise<NextpressMenuItem[]> {
  return resolveMenuTree(await loadMenuTree(menuName), (name) =>
    nextpressRegistries.functionalMenuItems.get(name)
  );
}
