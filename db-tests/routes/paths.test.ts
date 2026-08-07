import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, testDb, truncateAll } from "../client";

// A row's own tree_path and url_path are written by a plpgsql trigger, a
// move or delete rewrites its subtree in one statement, and the unique keys
// keep a url from answering to two rows of one type -- none of it exists in a
// mock.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { addRoute, deleteRoute, moveRoute, saveTargetRoute } = await import(
  "NextPress/db/queries/routes"
);
const { routes } = await import("NextPress/db/schema/routes");

async function pathsOf(id: number): Promise<{ tree: string; url: string }> {
  const [row] = await testDb
    .select({ tree: routes.treePath, url: routes.urlPath })
    .from(routes)
    .where(eq(routes.id, id));
  return { tree: row.tree, url: row.url };
}

async function redirects() {
  return testDb
    .select({ url: routes.urlPath, refId: routes.refId, tree: routes.treePath, updatedAt: routes.updatedAt })
    .from(routes)
    .where(eq(routes.routeType, "redirect"));
}

async function exists(id: number): Promise<boolean> {
  return (await testDb.select().from(routes).where(eq(routes.id, id))).length > 0;
}

beforeEach(truncateAll);
afterAll(closeTestDb);

test("a root route's tree_path is its own id, and its url_path is its slug", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blogPost", null);

  expect(await pathsOf(root)).toEqual({ tree: `${root}`, url: "post" });
});

test("a child's paths extend its parent's", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blogPost", null);
  const child = await addRoute(root, "hello", "pageType:blogPost", 1);
  const grandchild = await addRoute(child, "part-2", "pageType:blogPost", 2);

  expect(await pathsOf(grandchild)).toEqual({
    tree: `${root}.${child}.${grandchild}`,
    url: "post/hello/part-2",
  });
});

test("renaming a route rewrites every descendant's url_path and keeps their tree_path", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blog", null);
  const child = await addRoute(root, "hello", "pageType:blog", 1);
  const grandchild = await addRoute(child, "part-2", "pageType:blog", 2);

  await saveTargetRoute(null, "blog", "pageTypeRoot:blog", null, null, false);

  expect(await pathsOf(root)).toEqual({ tree: `${root}`, url: "blog" });
  expect(await pathsOf(child)).toEqual({ tree: `${root}.${child}`, url: "blog/hello" });
  expect(await pathsOf(grandchild)).toEqual({
    tree: `${root}.${child}.${grandchild}`,
    url: "blog/hello/part-2",
  });
});

test("a rename leaves a sibling that only shares the slug's prefix alone", async () => {
  await addRoute(null, "post", "pageTypeRoot:blog", null);
  const posts = await addRoute(null, "posts", "pageTypeRoot:shop", null);
  const item = await addRoute(posts, "x", "pageType:shop", 9);

  await saveTargetRoute(null, "blog", "pageTypeRoot:blog", null, null, false);

  expect((await pathsOf(item)).url).toBe("posts/x");
});

test("renaming with redirects leaves one per moved row, referring to that row, with tree_path 0", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blog", null);
  const child = await addRoute(root, "hello", "pageType:blog", 1);

  await saveTargetRoute(null, "blog", "pageTypeRoot:blog", null, null, true);

  const rows = await redirects();
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ url: "post", refId: root, tree: "0" }),
      expect.objectContaining({ url: "post/hello", refId: child, tree: "0" }),
    ])
  );
  expect(rows).toHaveLength(2);
});

test("renaming without redirects leaves none", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blog", null);
  await addRoute(root, "hello", "pageType:blog", 1);

  await saveTargetRoute(null, "blog", "pageTypeRoot:blog", null, null, false);

  expect(await redirects()).toEqual([]);
});

test("a later rename leaves older redirects untouched -- they refer to the row, not its url", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blog", null);
  await addRoute(root, "hello", "pageType:blog", 1);
  await saveTargetRoute(null, "blog", "pageTypeRoot:blog", null, null, true);
  const before = await redirects();

  await saveTargetRoute(null, "news", "pageTypeRoot:blog", null, null, true);

  expect(await redirects()).toEqual(expect.arrayContaining(before));
  expect(await redirects()).toHaveLength(4);
});

test("renaming back to an old slug deletes the redirect there instead of pointing a url at itself", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blog", null);
  const child = await addRoute(root, "hello", "pageType:blog", 1);
  await saveTargetRoute(null, "blog", "pageTypeRoot:blog", null, null, true);

  await saveTargetRoute(null, "post", "pageTypeRoot:blog", null, null, true);

  expect(await pathsOf(child)).toEqual({ tree: `${root}.${child}`, url: "post/hello" });
  expect((await redirects()).map((row) => row.url).sort()).toEqual(["blog", "blog/hello"]);
});

test("moving a route recomputes its subtree's paths from the new parent and leaves redirects", async () => {
  const blog = await addRoute(null, "blog", "pageTypeRoot:blog", null);
  const news = await addRoute(null, "news", "pageTypeRoot:news", null);
  const post = await addRoute(blog, "hello", "pageType:blog", 1);
  const part = await addRoute(post, "part-2", "pageType:blog", 2);

  await moveRoute(post, news, "hi", "pageType:blog", "Hi", true);

  expect(await pathsOf(post)).toEqual({ tree: `${news}.${post}`, url: "news/hi" });
  expect(await pathsOf(part)).toEqual({ tree: `${news}.${post}.${part}`, url: "news/hi/part-2" });
  const [moved] = await testDb.select().from(routes).where(eq(routes.id, post));
  expect(moved).toMatchObject({ refId: news, slug: "hi", label: "Hi" });
  expect(await redirects()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ url: "blog/hello", refId: post }),
      expect.objectContaining({ url: "blog/hello/part-2", refId: part }),
    ])
  );
});

test("moving a child to the root makes its tree_path start at itself", async () => {
  const blog = await addRoute(null, "blog", "pageTypeRoot:blog", null);
  const post = await addRoute(blog, "hello", "pageType:blog", 1);
  const part = await addRoute(post, "part-2", "pageType:blog", 2);

  await moveRoute(post, null, "hello", "pageType:blog", null, false);

  expect(await pathsOf(post)).toEqual({ tree: `${post}`, url: "hello" });
  expect(await pathsOf(part)).toEqual({ tree: `${post}.${part}`, url: "hello/part-2" });
});

test("a route cannot move under its own descendant -- its path would be a cycle", async () => {
  const a = await addRoute(null, "a", "pageType:page", null);
  const child = await addRoute(a, "child", "pageType:page", 1);

  await expect(moveRoute(a, child, "a", "pageType:page", null, true)).rejects.toThrow(/cannot move/);
  expect(await pathsOf(a)).toEqual({ tree: `${a}`, url: "a" });
  expect(await redirects()).toEqual([]);
});

test("two concurrent renames of the same route serialise -- neither url is left without a redirect", async () => {
  const root = await addRoute(null, "post", "pageTypeRoot:blog", null);

  // Both read the route while it is still at "post". Without a lock, both
  // would compute their new url from that same snapshot: whichever commits
  // last would leave the other's url stranded with no redirect pointing at
  // the row that abandoned it.
  await Promise.all([
    moveRoute(root, null, "blog", "pageTypeRoot:blog", null, true),
    moveRoute(root, null, "news", "pageTypeRoot:blog", null, true),
  ]);

  const finalUrl = (await pathsOf(root)).url;
  expect(["blog", "news"]).toContain(finalUrl);

  const rows = await redirects();
  const urls = new Set(rows.map((row) => row.url));
  // Every url the route has ever had, other than the one it holds now, must
  // have a redirect -- "post", and whichever of "blog"/"news" lost the race.
  for (const url of ["post", "blog", "news"]) {
    if (url === finalUrl) continue;
    expect(urls.has(url)).toBe(true);
  }
});

test("a route cannot move under a parent that does not exist", async () => {
  const a = await addRoute(null, "a", "pageType:page", null);

  await expect(moveRoute(a, 999, "a", "pageType:page", null, true)).rejects.toThrow(/cannot move/);
});

test("deleting a route moves its children to the new parent, with redirects, and removes it and its redirects", async () => {
  const blog = await addRoute(null, "blog", "pageTypeRoot:blog", null);
  const news = await addRoute(null, "news", "pageTypeRoot:news", null);
  const post = await addRoute(blog, "hello", "pageType:blog", 1);
  await saveTargetRoute(null, "old-blog", "pageTypeRoot:blog", null, null, true);
  await saveTargetRoute(null, "blog", "pageTypeRoot:blog", null, null, true);

  await deleteRoute(blog, news, true);

  expect(await exists(blog)).toBe(false);
  expect(await pathsOf(post)).toEqual({ tree: `${news}.${post}`, url: "news/hello" });
  const rows = await redirects();
  expect(rows.every((row) => row.refId === post)).toBe(true);
  expect(rows.map((row) => row.url).sort()).toEqual(["blog/hello", "old-blog/hello"]);
});

test("deleting a route to the root without redirects moves the children to the root and leaves none", async () => {
  const blog = await addRoute(null, "blog", "pageTypeRoot:blog", null);
  const post = await addRoute(blog, "hello", "pageType:blog", 1);
  const part = await addRoute(post, "part-2", "pageType:blog", 2);

  await deleteRoute(blog, null, false);

  expect(await pathsOf(post)).toEqual({ tree: `${post}`, url: "hello" });
  expect(await pathsOf(part)).toEqual({ tree: `${post}.${part}`, url: "hello/part-2" });
  const [moved] = await testDb.select().from(routes).where(eq(routes.id, post));
  expect(moved.refId).toBeNull();
  expect(await redirects()).toEqual([]);
});

test("deleting a route can move a child back onto one of its own old urls -- that redirect is dropped", async () => {
  const blog = await addRoute(null, "blog", "pageTypeRoot:blog", null);
  const post = await addRoute(null, "hello", "pageType:blog", 1);
  await moveRoute(post, blog, "hello", "pageType:blog", null, true);

  await deleteRoute(blog, null, true);

  expect(await pathsOf(post)).toEqual({ tree: `${post}`, url: "hello" });
  expect((await redirects()).map((row) => row.url)).toEqual(["blog/hello"]);
});

test("deleting the middle of three stacked redirects drops it and every older one, leaving only the youngest", async () => {
  // Oldest: page's child at a/b moves away.
  const page = await addRoute(null, "a", "pageType:page", 1);
  const pageB = await addRoute(page, "b", "pageType:page", 2);
  await moveRoute(pageB, null, "c", "pageType:page", null, true);

  // Middle: a type root's child lands on a/b too (a different target type,
  // so no collision with the leftover redirect), then moves away.
  const typeRoot = await addRoute(null, "type-root", "pageTypeRoot:somePageType", null);
  await moveRoute(typeRoot, null, "a", "pageTypeRoot:somePageType", null, false);
  const typeChild = await addRoute(typeRoot, "b", "pageType:somePageType", 3);
  await moveRoute(typeChild, typeRoot, "d", "pageType:somePageType", null, true);

  // Youngest: a third, unrelated target also lands on a/b, then moves away.
  const otherRoot = await addRoute(null, "other-root", "pageTypeRoot:otherType", null);
  await moveRoute(otherRoot, null, "a", "pageTypeRoot:otherType", null, false);
  const otherChild = await addRoute(otherRoot, "b", "pageType:otherType", 9);
  await moveRoute(otherChild, otherRoot, "e", "pageType:otherType", null, true);

  const beforeDelete = await redirects();
  expect(beforeDelete.every((row) => row.url === "a/b")).toBe(true);
  expect(new Set(beforeDelete.map((row) => row.refId))).toEqual(
    new Set([pageB, typeChild, otherChild])
  );

  // Delete the middle one, not the youngest.
  await deleteRoute(typeChild, typeRoot, true);

  // The middle redirect is dropped because typeChild itself is deleted. The
  // oldest, page's redirect, is older than the one just dropped, so it goes
  // too. The youngest, otherChild's redirect, is not older than anything
  // dropped, so it alone survives.
  const afterDelete = await redirects();
  expect(afterDelete).toHaveLength(1);
  expect(afterDelete[0].refId).toBe(otherChild);
});

test("a route cannot be deleted into its own subtree", async () => {
  const blog = await addRoute(null, "blog", "pageTypeRoot:blog", null);
  const post = await addRoute(blog, "hello", "pageType:blog", 1);

  await expect(deleteRoute(blog, post, true)).rejects.toThrow(/cannot be deleted/);
  expect(await exists(blog)).toBe(true);
});

test("a missing parent is refused", async () => {
  await expect(addRoute(999, "orphan", "pageType:page", null)).rejects.toThrow();
});

test("two root routes of one type cannot share a slug -- their url_path collides", async () => {
  await addRoute(null, "about", "pageType:page", 1);

  await expect(addRoute(null, "about", "pageType:page", 2)).rejects.toThrow();
});

test("a page and a type's root may share a root slug, since their target types differ", async () => {
  await addRoute(null, "post", "pageType:page", 1);

  await expect(
    addRoute(null, "post", "pageTypeRoot:blogPost", null)
  ).resolves.toBeTypeOf("number");
});

test("a redirect row keeps the url_path and tree_path it is given -- its ref_id is not a parent", async () => {
  const target = await addRoute(null, "new", "pageType:page", 1);

  const [row] = await testDb
    .insert(routes)
    .values({
      refId: target,
      slug: "old",
      targetType: "pageType:page",
      targetId: 1,
      routeType: "redirect",
      urlPath: "old",
      treePath: "0",
    })
    .returning({ urlPath: routes.urlPath, treePath: routes.treePath });

  expect(row).toEqual({ urlPath: "old", treePath: "0" });
});

test("a redirect row must refer to a row", async () => {
  await expect(
    testDb.insert(routes).values({
      slug: "old",
      targetType: "pageType:page",
      targetId: 1,
      routeType: "redirect",
      urlPath: "old",
      treePath: "0",
    })
  ).rejects.toThrow();
});
