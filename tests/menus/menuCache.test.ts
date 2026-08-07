import { beforeEach, expect, test, vi } from "vitest";
import type { StoredMenuItem } from "NextPress/db/queries/menus";

const listMenuItems = vi.fn<(menuName: string) => Promise<StoredMenuItem[]>>();
vi.mock("NextPress/db/queries/menus", () => ({ listMenuItems }));

const { loadMenuTree, purgeMenus } = await import("NextPress/menus/menuCache");

function items(label: string): StoredMenuItem[] {
  return [
    {
      id: 1,
      parentId: null,
      position: 0,
      label,
      menuItemType: "route",
      routeId: 1,
      urlPath: "about",
      targetType: "pageType:page",
      fallbackUrlPath: null,
      fallbackTargetType: null,
      functionalMenuItemName: null,
      customUrl: null,
      openInNewTab: false,
    },
  ];
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => (resolve = settle));
  return { promise, resolve };
}

beforeEach(() => {
  purgeMenus(["primary"]);
  listMenuItems.mockReset();
});

test("concurrent misses share one load", async () => {
  listMenuItems.mockResolvedValue(items("About"));

  const [a, b] = await Promise.all([loadMenuTree("primary"), loadMenuTree("primary")]);

  expect(listMenuItems).toHaveBeenCalledTimes(1);
  expect(a).toBe(b);
});

test("a hit is served without a load", async () => {
  listMenuItems.mockResolvedValue(items("About"));

  await loadMenuTree("primary");
  await loadMenuTree("primary");

  expect(listMenuItems).toHaveBeenCalledTimes(1);
});

test("a purge during a load keeps that load out of the cache", async () => {
  const stale = deferred<StoredMenuItem[]>();
  listMenuItems.mockReturnValueOnce(stale.promise).mockResolvedValue(items("New"));

  const waiting = loadMenuTree("primary");
  purgeMenus(["primary"]);
  stale.resolve(items("Old"));

  // The request that waited still gets its answer.
  expect((await waiting).menuItems[0].label).toBe("Old");
  expect((await loadMenuTree("primary")).menuItems[0].label).toBe("New");
});

test("a failed load is not cached", async () => {
  listMenuItems.mockRejectedValueOnce(new Error("down")).mockResolvedValue(items("About"));

  await expect(loadMenuTree("primary")).rejects.toThrow("down");
  expect((await loadMenuTree("primary")).menuItems[0].label).toBe("About");
});
