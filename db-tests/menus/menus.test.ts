import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, testDb, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The foreign keys' cascade and set-null actions, and the site option's JSON
// round trip, only exist in Postgres.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const {
  addMenuName,
  listMenuItems,
  listMenuNames,
  listMenuRoutesPage,
  menuNamesInBranch,
  removeMenuName,
  replaceMenu,
  storedFunctionalNames,
} = await import("NextPress/db/queries/menus");
const { addRoute, deleteRoute, saveTargetRoute } = await import("NextPress/db/queries/routes");
const { getMenu } = await import("NextPress/menus/getMenu");
const { purgeMenus } = await import("NextPress/menus/menuCache");
const { menuItems } = await import("NextPress/db/schema/menus");
const { routes } = await import("NextPress/db/schema/routes");

// Makes "pageType:page" active, so a route item's link is live.
registerCorePageTypes();

// The cache outlives a test; every test here reuses the same menu names.
beforeEach(async () => {
  await truncateAll();
  purgeMenus(["primary", "footer", "Footer", "side", "nothing"]);
});
afterAll(closeTestDb);

function item(label: string, routeId: number | null) {
  return { label, routeId, functionName: null, customUrl: null, openInNewTab: false, children: [] };
}

test("a saved tree reads back with its nesting and order", async () => {
  const about = await addRoute(null, "about", "pageType:page", 1);
  const team = await addRoute(null, "team", "pageType:page", 2);
  const contact = await addRoute(null, "contact", "pageType:page", 3);

  await replaceMenu("primary", [
    { label: "About", routeId: about, functionName: null, customUrl: null, openInNewTab: false, children: [item("Team", team)] },
    item("Contact", contact),
  ]);

  expect(await getMenu("primary")).toEqual([
    {
      label: "About",
      link: "/about",
      newTab: false,
      children: [{ label: "Team", link: "/team", newTab: false, children: [] }],
    },
    { label: "Contact", link: "/contact", newTab: false, children: [] },
  ]);
});

test("a save replaces the menu's items and leaves other menus alone", async () => {
  const about = await addRoute(null, "about", "pageType:page", 1);

  await replaceMenu("primary", [item("Old", about)]);
  await replaceMenu("footer", [item("Footer", about)]);
  await replaceMenu("primary", [item("New", about)]);

  expect((await listMenuItems("primary")).map((row) => row.label)).toEqual(["New"]);
  expect((await listMenuItems("footer")).map((row) => row.label)).toEqual(["Footer"]);
});

test("a menu with no items reads as an empty list", async () => {
  expect(await getMenu("nothing")).toEqual([]);
});

test("deleting a route deletes its menu items with their sub-items", async () => {
  const about = await addRoute(null, "about", "pageType:page", 1);
  const team = await addRoute(about, "team", "pageType:page", 2);
  const contact = await addRoute(null, "contact", "pageType:page", 3);

  await replaceMenu("primary", [
    { label: "About", routeId: about, functionName: null, customUrl: null, openInNewTab: false, children: [item("Team", team)] },
    item("Contact", contact),
  ]);
  await replaceMenu("footer", [item("Team", team)]);
  await deleteRoute(about, null, false);

  expect(await getMenu("primary")).toEqual([{ label: "Contact", link: "/contact", newTab: false, children: [] }]);
  expect(await getMenu("footer")).toEqual([{ label: "Team", link: "/team", newTab: false, children: [] }]);
});

test("deleting a parent item deletes its children", async () => {
  const about = await addRoute(null, "about", "pageType:page", 1);

  await replaceMenu("primary", [
    { label: "About", routeId: about, functionName: null, customUrl: null, openInNewTab: false, children: [item("Team", about)] },
  ]);
  const [parent] = await testDb
    .select({ id: menuItems.id })
    .from(menuItems)
    .where(eq(menuItems.label, "About"));
  await testDb.delete(menuItems).where(eq(menuItems.id, parent.id));

  expect(await listMenuItems("primary")).toEqual([]);
});

test("menu names start with primary and refuse case-insensitive duplicates", async () => {
  expect(await addMenuName("  Footer ")).toEqual({ name: "Footer" });
  expect(await addMenuName("footer")).toHaveProperty("error");
  expect(await addMenuName("Primary")).toHaveProperty("error");
  expect(await addMenuName("   ")).toHaveProperty("error");

  expect(await listMenuNames()).toEqual(["primary", "Footer"]);
});

test("removing a menu name deletes its items", async () => {
  const about = await addRoute(null, "about", "pageType:page", 1);
  await addMenuName("Footer");
  await replaceMenu("Footer", [item("About", about)]);

  await removeMenuName("Footer");

  expect(await listMenuNames()).toEqual(["primary"]);
  expect(await listMenuItems("Footer")).toEqual([]);
});

test("the primary menu cannot be removed", async () => {
  await expect(removeMenuName("primary")).rejects.toThrow();
});

test("a route page holds only canonical rows of the type, newest first", async () => {
  const touched = await addRoute(null, "touched", "pageType:page", 1);
  const untouched = await addRoute(null, "untouched", "pageType:page", 2);
  await addRoute(null, "post", "pageTypeRoot:blog", null);
  await testDb
    .insert(routes)
    .values({ refId: untouched, slug: "gone", routeType: "redirect", targetType: "pageType:page", targetId: 2, urlPath: "gone" });
  // A trigger sets updated_at on every update.
  await testDb.update(routes).set({ label: "Touched" }).where(eq(routes.id, touched));

  const rows = await listMenuRoutesPage(["pageType:page"], 1);

  expect(rows.map((row) => row.routeId)).toEqual([touched, untouched]);
});

test("a taxonomy's root comes before its terms", async () => {
  const root = await addRoute(null, "category", "taxonomyRoot:category", null);
  const news = await addRoute(root, "news", "taxonomy:category", 1);

  const rows = await listMenuRoutesPage(["taxonomyRoot:category", "taxonomy:category"], 1);

  expect(rows.map((row) => row.routeId)).toEqual([root, news]);
});

test("route pages hold fifty rows each", async () => {
  for (let id = 1; id <= 51; id++) await addRoute(null, `p${id}`, "pageType:page", id);

  expect(await listMenuRoutesPage(["pageType:page"], 1)).toHaveLength(50);
  expect(await listMenuRoutesPage(["pageType:page"], 2)).toHaveLength(1);
});

test("menuNamesInBranch finds each menu that links to the route once", async () => {
  const about = await addRoute(null, "about", "pageType:page", 1);
  const team = await addRoute(null, "team", "pageType:page", 2);

  await replaceMenu("primary", [item("About", about), item("Again", about)]);
  await replaceMenu("footer", [item("About", about)]);
  await replaceMenu("side", [item("Team", team)]);

  expect((await menuNamesInBranch(about)).sort()).toEqual(["footer", "primary"]);
});

test("menuNamesInBranch also finds the menus that link to a route under it", async () => {
  const about = await addRoute(null, "about", "pageType:page", 1);
  const team = await addRoute(about, "team", "pageType:page", 2);
  const lead = await addRoute(team, "lead", "pageType:page", 3);
  const contact = await addRoute(null, "contact", "pageType:page", 4);

  await replaceMenu("side", [item("Team", team)]);
  await replaceMenu("footer", [item("Lead", lead)]);
  await replaceMenu("primary", [item("Contact", contact)]);

  expect((await menuNamesInBranch(about)).sort()).toEqual(["footer", "side"]);
});

test("saveTargetRoute returns the menus of a moved route only", async () => {
  const created = await saveTargetRoute(null, "about", "pageType:page", 1, "About", true);
  expect(created.menuNames).toEqual([]);
  const [route] = await testDb.select({ id: routes.id }).from(routes);
  await replaceMenu("primary", [item("About", route.id)]);

  const renamed = await saveTargetRoute(null, "about", "pageType:page", 1, "Renamed", true);
  expect(renamed.menuNames).toEqual([]);
  const moved = await saveTargetRoute(null, "about-us", "pageType:page", 1, "About", true);
  expect(moved.menuNames).toEqual(["primary"]);
});

test("saveTargetRoute returns the id of the canonical route, the same after a move", async () => {
  const created = await saveTargetRoute(null, "about", "pageType:page", 1, "About", true);
  const moved = await saveTargetRoute(null, "about-us", "pageType:page", 1, "About", true);

  const [canonical] = await testDb.select({ id: routes.id }).from(routes).where(eq(routes.routeType, "canonical"));
  expect(created.routeId).toBe(canonical.id);
  expect(moved.routeId).toBe(canonical.id);
});

test("the cached tree is served until the menu is invalidated", async () => {
  const about = await addRoute(null, "about", "pageType:page", 1);
  await replaceMenu("primary", [item("Old", about)]);
  await getMenu("primary");

  await replaceMenu("primary", [item("New", about)]);
  expect((await getMenu("primary")).map((entry) => entry.label)).toEqual(["Old"]);

  purgeMenus(["primary"]);
  expect((await getMenu("primary")).map((entry) => entry.label)).toEqual(["New"]);
});

test("a functional item round-trips and renders its function's result", async () => {
  nextpressRegistries.functionalMenuItems.register(testAddon("db-test", { functionalMenuItems: [{ name: "test.greeting", label: "Greeting", function: () => ({
    link: "/hello",
    newTab: false,
    children: [],
  }) }] }));

  await replaceMenu("primary", [
    { label: "Hi there", routeId: null, functionName: "test.greeting", customUrl: null, openInNewTab: false, children: [] },
    { label: "Gone", routeId: null, functionName: "test.missing", customUrl: null, openInNewTab: false, children: [] },
  ]);

  const [row] = await listMenuItems("primary");
  expect(row).toMatchObject({ menuItemType: "functional", functionalMenuItemName: "test.greeting" });
  expect(await storedFunctionalNames("primary")).toEqual(
    expect.arrayContaining(["test.greeting", "test.missing"])
  );
  expect(await getMenu("primary")).toEqual([
    { label: "Hi there", link: "/hello", newTab: false, children: [] },
  ]);

  nextpressRegistries.functionalMenuItems.unregisterAddon("plugin:db-test");
});

test("a custom URL item round-trips with its child and new-tab flag", async () => {
  const about = await addRoute(null, "about", "pageType:page", 1);

  await replaceMenu("primary", [
    {
      label: "Docs",
      routeId: null,
      functionName: null,
      customUrl: "https://example.com",
      openInNewTab: true,
      children: [item("About", about)],
    },
  ]);

  const [row] = await listMenuItems("primary");
  expect(row).toMatchObject({ menuItemType: "customUrl", customUrl: "https://example.com", openInNewTab: true });
  expect(await getMenu("primary")).toEqual([
    {
      label: "Docs",
      link: "https://example.com",
      newTab: true,
      children: [{ label: "About", link: "/about", newTab: false, children: [] }],
    },
  ]);
});
