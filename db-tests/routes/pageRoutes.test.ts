import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The page write and its route land in one transaction, so a failure of
// either must leave neither -- only a real database rolls back. Unpublish
// leaves the rows alone, trash and purge delete them; a rename can leave a
// `redirect` behind. The session, the guards and revalidation stand in for a
// request this test does not have.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: AUTHOR }),
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserCreatePageOfType: async () => ({ canPublish: true }),
  canCurrentUserEditPage: async () => ({ canPublish: true }),
  canCurrentUserPurgePage: async () => true,
  canCurrentUserDeletePage: async () => true,
  canCurrentUserUseBuilder: async () => true,
}));

const AUTHOR = "author";

const { savePage } = await import("NextPress/page-builder/actions");
const { purgePages, restorePages, trashPages } = await import("../../app/cpanel/(panel)/pages/deleteActions");
const { addPageTypeRoute, addRoute, findPageTypeRootId, lookupRoute } = await import(
  "NextPress/db/queries/routes"
);
const { routes } = await import("NextPress/db/schema/routes");
const { pages } = await import("NextPress/db/schema/pages");

async function routesOf(targetType: string, targetId: number) {
  return testDb
    .select()
    .from(routes)
    .where(and(eq(routes.targetType, targetType), eq(routes.targetId, targetId)));
}

async function canonicalRouteOf(targetType: string, targetId: number) {
  const rows = await routesOf(targetType, targetId);
  return rows.find((row) => row.routeType === "canonical");
}

async function save(input: {
  id?: number;
  slug: string;
  pageType?: string;
  status?: "draft" | "published";
  createRedirectRoute?: boolean;
}) {
  const result = await savePage({
    content: [],
    title: "Title",
    status: "published",
    ...input,
  });
  if (!result.ok) throw new Error(result.error);
  return result.page;
}

beforeAll(() => {
  nextpressRegistries.pageTypes.register(testAddon("core", {
    pageTypes: [{ name: "page" }],
    pageOptionGroups: [],
    pageOptions: [],
  }));
  nextpressRegistries.pageTypes.register(testAddon("blog", {
    pageTypes: [{ name: "blogPost", slug: "post" }],
    pageOptionGroups: [],
    pageOptions: [],
  }));
});

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(async () => {
  nextpressRegistries.pageTypes.unregisterAddon("plugin:core");
  nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");
  await closeTestDb();
});

test("a new published core page gets a root route pointing at it", async () => {
  const page = await save({ slug: "about" });

  expect(await canonicalRouteOf("pageType:page", page.id)).toMatchObject({
    refId: null,
    slug: "about",
    urlPath: "about",
  });
});

test("a renamed page moves its existing route rather than adding a second canonical row", async () => {
  const page = await save({ slug: "about" });
  const before = await canonicalRouteOf("pageType:page", page.id);

  await save({ id: page.id, slug: "about-us", createRedirectRoute: false });

  const rows = await routesOf("pageType:page", page.id);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: before?.id, slug: "about-us", urlPath: "about-us" });
});

test("renaming with the redirect flag on leaves the old url redirecting to the new one", async () => {
  const page = await save({ slug: "about" });

  await save({ id: page.id, slug: "about-us", createRedirectRoute: true });

  const canonical = await canonicalRouteOf("pageType:page", page.id);
  const rows = await routesOf("pageType:page", page.id);
  expect(rows).toHaveLength(2);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ routeType: "canonical", urlPath: "about-us" }),
      expect.objectContaining({ routeType: "redirect", urlPath: "about", refId: canonical?.id }),
    ])
  );
  expect(await lookupRoute(["about"])).toMatchObject([{ redirectPath: "about-us" }]);
});

test("renaming without the flag leaves no redirect, but an older one follows the row", async () => {
  const page = await save({ slug: "about" });
  await save({ id: page.id, slug: "about-us", createRedirectRoute: true });

  await save({ id: page.id, slug: "contact", createRedirectRoute: false });

  const rows = await routesOf("pageType:page", page.id);
  expect(rows.map((row) => row.urlPath).sort()).toEqual(["about", "contact"]);
  expect(await lookupRoute(["about"])).toMatchObject([{ redirectPath: "contact" }]);
});

test("renaming back to an old slug drops the stale redirect there instead of looping", async () => {
  const page = await save({ slug: "about" });
  await save({ id: page.id, slug: "about-us", createRedirectRoute: true });

  await save({ id: page.id, slug: "about", createRedirectRoute: false });

  const rows = await routesOf("pageType:page", page.id);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ routeType: "canonical", urlPath: "about" });
});

test("renaming back to an old slug, then away again, never collides on the row left behind", async () => {
  const page = await save({ slug: "about" });
  await save({ id: page.id, slug: "about-us", createRedirectRoute: true });
  await save({ id: page.id, slug: "about", createRedirectRoute: true });

  await save({ id: page.id, slug: "contact", createRedirectRoute: true });

  // Every old url refers to the one canonical row, so each lands on the
  // latest url, and none of them collided along the way.
  const canonical = await canonicalRouteOf("pageType:page", page.id);
  const rows = await routesOf("pageType:page", page.id);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ routeType: "canonical", urlPath: "contact" }),
      expect.objectContaining({ routeType: "redirect", urlPath: "about-us", refId: canonical?.id }),
      expect.objectContaining({ routeType: "redirect", urlPath: "about", refId: canonical?.id }),
    ])
  );
  expect(rows).toHaveLength(3);
});

test("a typed page hangs off its type's root route", async () => {
  await addPageTypeRoute("post", "blogPost", null);

  const page = await save({ slug: "hello", pageType: "blogPost" });

  expect(await canonicalRouteOf("pageType:blogPost", page.id)).toMatchObject({
    refId: await findPageTypeRootId("blogPost"),
    slug: "hello",
  });
});

test("a route collision rolls the page back -- a page without its route is unreachable", async () => {
  // A stray route holding the slug, with no page behind it.
  await addRoute(null, "about", "pageType:page", 999);

  const result = await savePage({
    content: [],
    title: "Title",
    status: "published",
    slug: "about",
  });

  expect(result).toEqual({ ok: false, error: 'The slug "about" is already taken.' });
  expect(await testDb.select().from(pages)).toEqual([]);
});

test("a typed page whose type has no root is not saved", async () => {
  const result = await savePage({
    content: [],
    title: "Title",
    status: "published",
    slug: "hello",
    pageType: "blogPost",
  });

  expect(result.ok).toBe(false);
  expect(await testDb.select().from(pages)).toEqual([]);
});

test("a new draft page gets no route at all -- it was never published, so there's no history to keep", async () => {
  const page = await save({ slug: "about", status: "draft" });

  expect(await routesOf("pageType:page", page.id)).toEqual([]);
});

test("unpublishing a page leaves its route and redirects alone -- the resolver 404s it", async () => {
  const page = await save({ slug: "about" });
  await save({ id: page.id, slug: "about-us" });
  const before = await routesOf("pageType:page", page.id);

  await save({ id: page.id, slug: "about-us", status: "draft" });

  expect(await routesOf("pageType:page", page.id)).toEqual(before);
});

test("a slug changed while unpublished moves the route only once the page is published", async () => {
  const page = await save({ slug: "about" });
  await save({ id: page.id, slug: "about", status: "draft" });

  await save({ id: page.id, slug: "about-us", status: "draft" });
  expect(await canonicalRouteOf("pageType:page", page.id)).toMatchObject({ urlPath: "about" });

  await save({ id: page.id, slug: "about-us" });
  expect(await canonicalRouteOf("pageType:page", page.id)).toMatchObject({ urlPath: "about-us" });
  expect(await lookupRoute(["about"])).toMatchObject([{ redirectPath: "about-us" }]);
});

test("publishing a draft adds its route", async () => {
  const page = await save({ slug: "about", status: "draft" });

  await save({ id: page.id, slug: "about" });

  expect(await canonicalRouteOf("pageType:page", page.id)).toMatchObject({ slug: "about" });
});

test("trashing a page deletes its route and every redirect to it", async () => {
  const page = await save({ slug: "about" });
  await save({ id: page.id, slug: "about-us" });

  expect(await trashPages([page.id])).toEqual({ ok: true });

  expect(await routesOf("pageType:page", page.id)).toEqual([]);
});

test("purging a page deletes its route", async () => {
  const page = await save({ slug: "about" });

  expect(await purgePages([page.id])).toEqual({ ok: true });

  expect(await routesOf("pageType:page", page.id)).toEqual([]);
});

test("purging a trashed page finds no route left, and succeeds", async () => {
  const page = await save({ slug: "about" });
  await trashPages([page.id]);

  expect(await purgePages([page.id])).toEqual({ ok: true });
});

test("a restored page republished later gets a fresh route", async () => {
  const page = await save({ slug: "about" });
  await trashPages([page.id]);
  await restorePages([page.id]);

  await save({ id: page.id, slug: "about" });

  expect(await routesOf("pageType:page", page.id)).toMatchObject([
    { routeType: "canonical", urlPath: "about" },
  ]);
});

test("trashing a page moves any route under it up to the page's own parent", async () => {
  const page = await save({ slug: "about" });
  const route = await canonicalRouteOf("pageType:page", page.id);
  const child = await addRoute(route!.id, "team", "pageType:page", 999);

  await trashPages([page.id]);

  expect(await lookupRoute(["team"])).toMatchObject([{ id: child, refId: null }]);
  expect(await lookupRoute(["about", "team"])).toMatchObject([
    { routeType: "redirect", redirectPath: "team" },
  ]);
});

test("purging one page leaves other pages' routes alone", async () => {
  const kept = await save({ slug: "kept" });
  const purged = await save({ slug: "purged" });

  await purgePages([purged.id]);

  expect(await canonicalRouteOf("pageType:page", kept.id)).toMatchObject({ slug: "kept" });
});
