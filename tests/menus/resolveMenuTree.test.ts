import { afterEach, describe, expect, test, vi } from "vitest";
import type { MenuTree, NextpressFuncMenuItem, NextpressMenuItem } from "NextPress/menus/buildMenuTree";
import type {
  FunctionalMenuItemFunction,
  RegisteredFunctionalMenuItem,
} from "NextPress/menus/functionalMenuItemRegistry";
import {
  FUNCTIONAL_MENU_ITEM_TIMEOUT_MS,
  resolveMenuTree,
} from "NextPress/menus/resolveMenuTree";

function func(functionName: string, label = functionName): NextpressFuncMenuItem {
  return { label, link: null, newTab: false, children: [], functionName };
}

// A functional item nested under a route item, and one at the top level.
function tree(): MenuTree {
  const nested = func("nested", "Typed nested");
  const top = func("top", "Typed top");
  const menuItems: NextpressMenuItem[] = [
    { label: "About", link: "/about", newTab: false, children: [nested] },
    top,
  ];
  return { menuItems, funcMenuItems: [nested, top] };
}

function registry(functions: Record<string, FunctionalMenuItemFunction>) {
  return (name: string): RegisteredFunctionalMenuItem | undefined =>
    functions[name] && { name, label: name, owner: "test", run: functions[name] };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("resolveMenuTree", () => {
  test("replaces each functional item with its function's result", async () => {
    const result = await resolveMenuTree(
      tree(),
      registry({
        nested: () => ({ label: "Log in", link: "/login", newTab: false, children: [] }),
        top: async () => ({ link: "/top", newTab: false, children: [{ label: "Child", link: "/c", newTab: false, children: [] }] }),
      })
    );

    expect(result).toEqual([
      { label: "About", link: "/about", newTab: false, children: [{ label: "Log in", link: "/login", newTab: false, children: [] }] },
      // No label from the function: the typed one stays.
      { label: "Typed top", link: "/top", newTab: false, children: [{ label: "Child", link: "/c", newTab: false, children: [] }] },
    ]);
  });

  test("removes an item that is missing, returns null or throws", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const result = await resolveMenuTree(
      tree(),
      registry({
        nested: () => null,
        top: () => {
          throw new Error("boom");
        },
      })
    );
    expect(result).toEqual([{ label: "About", link: "/about", newTab: false, children: [] }]);

    const missing = await resolveMenuTree(tree(), registry({}));
    expect(missing).toEqual([{ label: "About", link: "/about", newTab: false, children: [] }]);
  });

  test("removes an item whose function times out", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const pending = resolveMenuTree(
      tree(),
      registry({
        nested: () => new Promise(() => undefined),
        top: () => ({ link: "/top", newTab: false, children: [] }),
      })
    );
    await vi.advanceTimersByTimeAsync(FUNCTIONAL_MENU_ITEM_TIMEOUT_MS);

    expect(await pending).toEqual([
      { label: "About", link: "/about", newTab: false, children: [] },
      { label: "Typed top", link: "/top", newTab: false, children: [] },
    ]);
  });

  test("never changes the cached tree", async () => {
    const cached = tree();
    const before = structuredClone(cached.menuItems);

    await resolveMenuTree(
      cached,
      registry({ nested: () => null, top: () => ({ label: "X", link: "/x", newTab: false, children: [] }) })
    );

    expect(cached.menuItems).toEqual(before);
  });
});
