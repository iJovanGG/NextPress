import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, testDb, truncateAll } from "../client";

// A single index lookup on url_path: which rows come back, and what the
// caller does with more than one, is the query's whole behaviour.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { addRoute, addPageTypeRoute, findPageTypeRootId, lookupRoute } =
  await import("NextPress/db/queries/routes");
const { routes } = await import("NextPress/db/schema/routes");

beforeEach(truncateAll);
afterAll(closeTestDb);

test("a single segment matches its root route", async () => {
  const about = await addRoute(null, "about", "pageType:page", 7);

  expect(await lookupRoute(["about"])).toMatchObject([
    { id: about, refId: null, slug: "about", targetType: "pageType:page", targetId: 7 },
  ]);
});

test("both rows sharing a root segment come back -- choosing one is the caller's job", async () => {
  await addRoute(null, "post", "pageType:page", 7);
  await addRoute(null, "post", "pageTypeRoot:blogPost", null);

  const targetTypes = (await lookupRoute(["post"])).map((match) => match.targetType);

  expect(targetTypes.sort()).toEqual(["pageType:page", "pageTypeRoot:blogPost"]);
});

test("a nested path matches the row at that exact url, not its ancestors", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blogPost", null);
  const hello = await addRoute(root, "hello", "pageType:blogPost", 3);

  const matches = await lookupRoute(["post", "hello"]);

  expect(matches.map((match) => match.id)).toEqual([hello]);
  expect(await lookupRoute(["post"])).toMatchObject([{ id: root }]);
});

test("a child is only matched under its own parent's url", async () => {
  const blog = await addRoute(null, "post", "pageTypeRoot:blogPost", null);
  const shop = await addRoute(null, "shop", "pageTypeRoot:product", null);
  await addRoute(shop, "hello", "pageType:product", 9);
  await addRoute(blog, "other", "pageType:blogPost", 3);

  expect(await lookupRoute(["post", "hello"])).toEqual([]);
});

test("a path longer than the tree matches nothing", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blogPost", null);
  await addRoute(root, "hello", "pageType:blogPost", 3);

  expect(await lookupRoute(["post", "hello", "extra"])).toEqual([]);
});

test("an unknown root segment matches nothing", async () => {
  await addRoute(null, "about", "pageType:page", 7);

  expect(await lookupRoute(["nope"])).toEqual([]);
});

test("an empty path matches nothing", async () => {
  await addRoute(null, "about", "pageType:page", 7);

  expect(await lookupRoute([])).toEqual([]);
});

test("addPageTypeRoute creates the type's root once, however often the type registers", async () => {
  await addPageTypeRoute("post", "blogPost", null);
  await addPageTypeRoute("post", "blogPost", null);

  const rows = await testDb
    .select()
    .from(routes)
    .where(eq(routes.targetType, "pageTypeRoot:blogPost"));

  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ refId: null, slug: "post", targetId: null });
});

test("a changed type slug moves the root, redirects the old url, and every page under it follows", async () => {
  await addPageTypeRoute("post", "blogPost", null);
  const root = await findPageTypeRootId("blogPost");
  await addRoute(root, "hello", "pageType:blogPost", 3);

  await addPageTypeRoute("article", "blogPost", null);

  expect(await findPageTypeRootId("blogPost")).toBe(root);
  expect(await lookupRoute(["article", "hello"])).toMatchObject([
    { targetType: "pageType:blogPost", targetId: 3, routeType: "canonical" },
  ]);
  expect(await lookupRoute(["post", "hello"])).toMatchObject([
    { routeType: "redirect", redirectPath: "article/hello" },
  ]);
  expect(await lookupRoute(["post"])).toMatchObject([
    { routeType: "redirect", redirectPath: "article" },
  ]);
});

test("an old url redirects to wherever its row lives now, however many renames later", async () => {
  await addPageTypeRoute("post", "blogPost", null);
  await addRoute(await findPageTypeRootId("blogPost"), "hello", "pageType:blogPost", 3);

  await addPageTypeRoute("article", "blogPost", null);
  await addPageTypeRoute("news", "blogPost", null);

  expect(await lookupRoute(["post", "hello"])).toMatchObject([
    { routeType: "redirect", redirectPath: "news/hello" },
  ]);
  expect(await lookupRoute(["article", "hello"])).toMatchObject([
    { routeType: "redirect", redirectPath: "news/hello" },
  ]);
});

test("a canonical child carries no redirect path -- its ref_id is its parent", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blogPost", null);
  await addRoute(root, "hello", "pageType:blogPost", 3);

  expect(await lookupRoute(["post", "hello"])).toMatchObject([{ redirectPath: null }]);
});

test("a type with no root is an error, not a root-level page", async () => {
  await expect(findPageTypeRootId("blogPost")).rejects.toThrow(/no root route/);
});
