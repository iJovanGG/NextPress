import type { MenuTree, NextpressFuncMenuItem, NextpressMenuItem } from "./buildMenuTree";
import type { RegisteredFunctionalMenuItem } from "./functionalMenuItemRegistry";

export const FUNCTIONAL_MENU_ITEM_TIMEOUT_MS = 1000;

const TIMED_OUT = Symbol("timed out");

// Runs every functional item of a copy of the tree, so the cached tree is never
// changed. A missing name, a null, a throw or a timeout removes the item.
export async function resolveMenuTree(
  tree: MenuTree,
  find: (name: string) => RegisteredFunctionalMenuItem | undefined
): Promise<NextpressMenuItem[]> {
  const functional = new Set<NextpressMenuItem>(tree.funcMenuItems);
  const slots: { source: NextpressFuncMenuItem; copy: NextpressMenuItem; siblings: NextpressMenuItem[] }[] = [];

  function copy(items: NextpressMenuItem[]): NextpressMenuItem[] {
    const siblings: NextpressMenuItem[] = [];
    for (const item of items) {
      const copied = {
        label: item.label,
        link: item.link,
        newTab: item.newTab,
        children: copy(item.children),
      };
      if (functional.has(item)) {
        slots.push({ source: item as NextpressFuncMenuItem, copy: copied, siblings });
      }
      siblings.push(copied);
    }
    return siblings;
  }

  const menuItems = copy(tree.menuItems);

  const results = await Promise.allSettled(
    slots.map(({ source }) => runWithTimeout(source.functionName, find))
  );

  const removed = new Set<NextpressMenuItem>();
  results.forEach((result, index) => {
    const { source, copy: copied } = slots[index];

    if (result.status === "rejected") {
      console.warn(`[nextpress] functional menu item "${source.functionName}" failed:`, result.reason);
      removed.add(copied);
      return;
    }
    if (result.value === null) {
      removed.add(copied);
      return;
    }

    copied.label = result.value.label || source.label;
    copied.link = result.value.link;
    copied.newTab = result.value.newTab;
    copied.children = result.value.children;
  });

  for (const { siblings } of slots) {
    for (let at = siblings.length - 1; at >= 0; at--) {
      if (removed.has(siblings[at])) siblings.splice(at, 1);
    }
  }

  return menuItems;
}

// A miss resolves to null: an inactive addon's item is expected, not an error.
async function runWithTimeout(
  functionName: string,
  find: (name: string) => RegisteredFunctionalMenuItem | undefined
) {
  const registered = find(functionName);
  if (!registered) return null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), FUNCTIONAL_MENU_ITEM_TIMEOUT_MS);
  });

  try {
    const result = await Promise.race([registered.run(), timeout]);
    if (result === TIMED_OUT) {
      throw new Error(`timed out after ${FUNCTIONAL_MENU_ITEM_TIMEOUT_MS} ms`);
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}
