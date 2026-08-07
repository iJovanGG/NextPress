import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// A post under a term keeps a fallback row under its type root, which serves
// while the term's taxonomy is inactive. The statuses come from the registry
// the addon manager syncs; these tests register and sync the same way.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: AUTHOR }),
}));
// Only the taxonomy's assign capability goes through this; a test turns it off.
const capability = vi.hoisted(() => ({ canAssign: true }));
vi.mock("NextPress/authorization/capabilities", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  currentUserCan: async () => capability.canAssign,
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserCreatePageOfType: async () => ({ canPublish: true }),
  canCurrentUserEditPage: async () => ({ canPublish: true }),
  canCurrentUserPurgePage: async () => true,
  canCurrentUserDeletePage: async () => true,
  canCurrentUserUseBuilder: async () => true,
}));

const AUTHOR = "author";

const { loadPage, savePage } = await import("NextPress/page-builder/actions");
const { trashPages } = await import("../../app/cpanel/(panel)/pages/deleteActions");
const { addPageTypeRoute, addTaxonomyRoute, findPageRoute } = await import(
  "NextPress/db/queries/routes"
);
const { createTerm, updateTerm } = await import("NextPress/db/queries/terms");
const { listPageTerms } = await import("NextPress/db/queries/pageTerms");
const { listMenuItems, replaceMenu } = await import("NextPress/db/queries/menus");
const { buildMenuTree } = await import("NextPress/menus/buildMenuTree");
const { listGroupRoutesPage, menuRouteGroups } = await import("NextPress/menus/menuRouteGroups");
const { resolveRoute } = await import("NextPress/routing/resolveRoute");
const { routes } = await import("NextPress/db/schema/routes");
const { pages } = await import("NextPress/db/schema/pages");

const category = { name: "category" };
const capabilities = {
  manage: "manage_terms",
  edit: "manage_terms",
  delete: "manage_terms",
  assign: "manage_terms",
};

function ownedBy(name: string) {
  const owner = `plugin:${name}`;
  return {
    pageTypes: nextpressRegistries.pageTypes.ownedBy(owner).pageTypes.map((pageType) => pageType.name),
    taxonomies: nextpressRegistries.taxonomies.ownedBy(owner),
  };
}

function activateBlog() {
  nextpressRegistries.pageTypes.register(testAddon("blog", {
    pageTypes: [{ name: "blogPost", slug: "post" }],
    pageOptionGroups: [],
    pageOptions: [],
  }));
  nextpressRegistries.targetTypes.sync(ownedBy("blog"));
}

function activateTaxonomy() {
  nextpressRegistries.taxonomies.register(testAddon("tax", { taxonomies: [
    { name: "category", pluralLabel: "Categories", routable: true, slug: "category", pageTypes: ["blogPost"], capabilities },
    { name: "tag", slug: "tag", pageTypes: ["blogPost"], capabilities },
    { name: "genre", slug: "genre", pageTypes: ["page"], capabilities },
  ] }));
  nextpressRegistries.targetTypes.sync(ownedBy("tax"));
}

function deactivate(owner: string) {
  const affected = ownedBy(owner);
  nextpressRegistries.pageTypes.unregisterAddon(`plugin:${owner}`);
  nextpressRegistries.taxonomies.unregisterAddon(`plugin:${owner}`);
  nextpressRegistries.targetTypes.sync(affected);
}

beforeAll(() => {
  registerCorePageTypes();
  activateBlog();
  activateTaxonomy();
});

beforeEach(async () => {
  capability.canAssign = true;
  await truncateAll();
  await seedUser(AUTHOR);
  await addPageTypeRoute("post", "blogPost", "Posts");
  await addTaxonomyRoute("category", "category", "Categories");
  await addTaxonomyRoute("tag", "tag", "Tags");
  await addTaxonomyRoute("genre", "genre", "Genres");
});

afterAll(async () => {
  deactivate("tax");
  deactivate("blog");
  deactivate("core");
  await closeTestDb();
});

async function term(title: string, taxonomy = category): Promise<number> {
  const result = await createTerm(taxonomy, { title, slug: "", parentId: null });
  if ("error" in result) throw new Error(result.error);
  return result.id;
}

// A url parent must be one of the page's terms, so a parent goes in as one.
async function save(input: {
  id?: number;
  slug: string;
  urlParentId?: number | null;
  terms?: Record<string, number[]>;
}) {
  const result = await savePage({
    content: [],
    title: "Hello",
    status: "published",
    pageType: "blogPost",
    ...(typeof input.urlParentId === "number" && { terms: { category: [input.urlParentId] } }),
    ...input,
  });
  if (!result.ok) throw new Error(result.error);
  return result.page;
}

// A term's own row can share the page's target id.
async function rowsOf(pageId: number) {
  const rows = await testDb
    .select()
    .from(routes)
    .where(eq(routes.targetId, pageId))
    .orderBy(routes.id);
  return rows.filter((row) => row.targetType !== "taxonomy:category");
}

async function fallbackOf(pageId: number) {
  const [row] = await testDb
    .select()
    .from(routes)
    .where(and(eq(routes.targetId, pageId), eq(routes.routeType, "fallback")));
  return row;
}

async function resolved(url: string): Promise<string> {
  try {
    const route = await resolveRoute(url.split("/"));
    if (route?.kind === "archive") return `archive:${route.archive.term?.slug ?? route.archive.taxonomy.name}`;
    return route ? `page:${route.page.id}` : "404";
  } catch (error) {
    return (error as Error).message;
  }
}

async function menuLink(routeId: number): Promise<string | null> {
  await replaceMenu("primary", [
    { label: "Hello", routeId, functionName: null, customUrl: null, openInNewTab: false, children: [] },
  ]);
  return buildMenuTree(await listMenuItems("primary")).menuItems[0].link;
}

async function withInactive(owner: string, reactivate: () => void, check: () => Promise<void>) {
  deactivate(owner);
  try {
    await check();
  } finally {
    reactivate();
  }
}

test("a post under a term gets its term url and a fallback row under its type root", async () => {
  const news = await term("News");
  const page = await save({ slug: "hello", urlParentId: news });

  const canonical = await findPageRoute("blogPost", page.id);
  const fallback = await fallbackOf(page.id);
  expect(canonical).toMatchObject({
    urlPath: "category/news/hello",
    targetType: "pageTax:blogPost:category",
    fallbackId: fallback.id,
  });
  expect(fallback).toMatchObject({
    urlPath: "post/hello",
    targetType: "fallbackPageTax:blogPost:category",
  });
  expect(page.meta).toEqual({ "core:urlParentId": news });

  expect(await resolved("category/news/hello")).toBe(`page:${page.id}`);
  expect(await resolved("post/hello")).toBe("404");
  expect(await menuLink(canonical!.id)).toBe("/category/news/hello");
});

test("a page's routeId is its canonical route, not its fallback", async () => {
  const page = await save({ slug: "hello", urlParentId: await term("News") });

  const canonical = await findPageRoute("blogPost", page.id);
  const [row] = await testDb.select({ routeId: pages.routeId }).from(pages).where(eq(pages.id, page.id));
  expect(row.routeId).toBe(canonical!.id);
  expect(row.routeId).not.toBe((await fallbackOf(page.id)).id);
});

test("with the taxonomy inactive, the term url redirects to the fallback, which serves", async () => {
  const page = await save({ slug: "hello", urlParentId: await term("News") });
  const canonical = await findPageRoute("blogPost", page.id);

  await withInactive("tax", activateTaxonomy, async () => {
    expect(await resolved("category/news/hello")).toBe("redirect:/post/hello");
    expect(await resolved("post/hello")).toBe(`page:${page.id}`);
    expect(await menuLink(canonical!.id)).toBe("/post/hello");
  });
});

test("with the page type inactive, neither url serves and the menu link is dead", async () => {
  const page = await save({ slug: "hello", urlParentId: await term("News") });
  const canonical = await findPageRoute("blogPost", page.id);

  await withInactive("blog", activateBlog, async () => {
    expect(await resolved("category/news/hello")).toBe("404");
    expect(await resolved("post/hello")).toBe("404");
    expect(await menuLink(canonical!.id)).toBeNull();
  });
});

test("a new url parent moves the row in place; back to the root drops the fallback", async () => {
  const news = await term("News");
  const sport = await term("Sport");
  const page = await save({ slug: "hello", urlParentId: news });
  const { id: routeId } = (await findPageRoute("blogPost", page.id))!;

  await save({ id: page.id, slug: "hello", urlParentId: sport });
  expect(await findPageRoute("blogPost", page.id)).toMatchObject({
    id: routeId,
    urlPath: "category/sport/hello",
  });
  expect(await resolved("category/news/hello")).toBe("redirect:/category/sport/hello");

  const back = await save({ id: page.id, slug: "hello", urlParentId: null });
  expect(back.meta).toEqual({ "core:urlParentId": null });
  expect(await findPageRoute("blogPost", page.id)).toMatchObject({
    id: routeId,
    urlPath: "post/hello",
    targetType: "pageType:blogPost",
    fallbackId: null,
  });
  expect(await fallbackOf(page.id)).toBeUndefined();

  // The redirects stay, and take the row's new type.
  const redirects = (await rowsOf(page.id)).filter((row) => row.routeType === "redirect");
  expect(redirects.map((row) => [row.urlPath, row.refId, row.targetType])).toEqual([
    ["category/news/hello", routeId, "pageType:blogPost"],
    ["category/sport/hello", routeId, "pageType:blogPost"],
  ]);
  expect(await resolved("category/news/hello")).toBe("redirect:/post/hello");
});

test("a page slug change moves the fallback with no redirect of its own", async () => {
  const page = await save({ slug: "hello", urlParentId: await term("News") });
  await save({ id: page.id, slug: "hello-2" });

  expect((await fallbackOf(page.id)).urlPath).toBe("post/hello-2");
  const redirects = (await rowsOf(page.id)).filter((row) => row.routeType === "redirect");
  expect(redirects.map((row) => row.urlPath)).toEqual(["category/news/hello"]);
});

test("a term slug change moves the term url and leaves the fallback", async () => {
  const news = await term("News");
  const page = await save({ slug: "hello", urlParentId: news });
  const before = await fallbackOf(page.id);

  const result = await updateTerm(category, news, { title: "News", slug: "latest", parentId: null });
  if ("error" in result) throw new Error(result.error);

  expect((await findPageRoute("blogPost", page.id))?.urlPath).toBe("category/latest/hello");
  expect(await fallbackOf(page.id)).toEqual(before);
});

test("a type root slug change moves the fallback with no redirect of its own", async () => {
  const page = await save({ slug: "hello", urlParentId: await term("News") });

  await addPageTypeRoute("articles", "blogPost", "Posts");

  expect((await fallbackOf(page.id)).urlPath).toBe("articles/hello");
  const redirects = (await rowsOf(page.id)).filter((row) => row.routeType === "redirect");
  expect(redirects).toEqual([]);
});

test("the menu editor's page group lists one route per page, at its live url", async () => {
  const page = await save({ slug: "hello", urlParentId: await term("News") });
  const { id: routeId } = (await findPageRoute("blogPost", page.id))!;
  const listed = async () => {
    const group = menuRouteGroups().find((candidate) => candidate.key === "pageType:blogPost")!;
    return (await listGroupRoutesPage(group, 1)).routes;
  };

  expect(await listed()).toEqual([{ routeId, label: "Hello", urlPath: "category/news/hello" }]);

  await withInactive("tax", activateTaxonomy, async () => {
    expect(await listed()).toEqual([{ routeId, label: "Hello", urlPath: "post/hello" }]);
  });
});

test("trashing a post deletes its fallback row too", async () => {
  const page = await save({ slug: "hello", urlParentId: await term("News") });

  expect(await trashPages([page.id])).toEqual({ ok: true });

  expect(await rowsOf(page.id)).toEqual([]);
});

test("a url parent sent in meta is checked like the input field", async () => {
  const result = await savePage({
    content: [],
    title: "Hello",
    status: "published",
    pageType: "blogPost",
    slug: "hello",
    meta: { "core:urlParentId": 999 },
  });

  expect(result).toEqual({ ok: false, error: "That url parent is not available." });
});

test("a stored url parent stays through a save while its taxonomy is inactive", async () => {
  const news = await term("News");
  const page = await save({ slug: "hello", urlParentId: news });

  await withInactive("tax", activateTaxonomy, async () => {
    // The settings modal sends the stored meta back unchanged.
    const result = await savePage({
      id: page.id,
      content: [],
      title: "Hello",
      status: "published",
      slug: "hello",
      meta: page.meta,
    });
    expect(result).toMatchObject({ ok: true, page: { meta: { "core:urlParentId": news } } });
    expect(await resolved("post/hello")).toBe(`page:${page.id}`);
  });
});

test("setting a url parent needs the taxonomy's assign capability", async () => {
  const news = await term("News");
  capability.canAssign = false;

  await expect(save({ slug: "hello", urlParentId: news })).rejects.toThrow(
    "You cannot assign Categories."
  );
});

test("clearing a url parent needs the assign capability too", async () => {
  const page = await save({ slug: "hello", urlParentId: await term("News") });
  capability.canAssign = false;

  await expect(save({ id: page.id, slug: "hello", urlParentId: null })).rejects.toThrow(
    "You cannot change this page's url parent."
  );
});

test("an unchanged url parent needs no capability", async () => {
  const page = await save({ slug: "hello", urlParentId: await term("News") });
  capability.canAssign = false;

  const result = await savePage({
    id: page.id,
    content: [],
    title: "Renamed",
    status: "published",
    slug: "hello",
    meta: page.meta,
  });
  expect(result).toMatchObject({ ok: true });
});

test("a core page cannot take a url parent", async () => {
  const news = await term("News");

  const result = await savePage({
    content: [],
    title: "Hello",
    status: "published",
    slug: "about",
    urlParentId: news,
  });

  expect(result).toEqual({ ok: false, error: "Pages cannot have a url parent." });
});

describe("page terms", () => {
  async function termIds(pageId: number) {
    return (await listPageTerms(pageId)).map((row) => row.id).sort((a, b) => a - b);
  }

  test("a save writes the sent taxonomy's terms and keeps the others", async () => {
    const news = await term("News");
    const sport = await term("Sport");
    const red = await term("Red", { name: "tag" });
    const page = await save({ slug: "hello", terms: { category: [news], tag: [red] } });
    expect(await termIds(page.id)).toEqual([news, red]);

    await save({ id: page.id, slug: "hello", terms: { category: [sport] } });

    expect(await termIds(page.id)).toEqual([sport, red]);
  });

  test("loadPage returns the terms by taxonomy, with their urls", async () => {
    const news = await term("News");
    const page = await save({ slug: "hello", terms: { category: [news] } });

    expect((await loadPage(page.id))?.terms).toEqual({
      category: [{ value: String(news), label: "News", urlPath: "category/news", depth: 0 }],
      tag: [],
    });
  });

  test("a term of another taxonomy is refused", async () => {
    const red = await term("Red", { name: "tag" });

    await expect(save({ slug: "hello", terms: { category: [red] } })).rejects.toThrow(
      "That term is not available."
    );
  });

  test("a taxonomy that does not list the page type is refused", async () => {
    const rock = await term("Rock", { name: "genre" });

    await expect(save({ slug: "hello", terms: { genre: [rock] } })).rejects.toThrow(
      "That taxonomy is not available."
    );
  });

  test("a change needs the taxonomy's assign capability; an unchanged set does not", async () => {
    const news = await term("News");
    const page = await save({ slug: "hello", terms: { category: [news] } });
    capability.canAssign = false;

    await expect(save({ id: page.id, slug: "hello", terms: { category: [] } })).rejects.toThrow(
      "You cannot assign Categories."
    );
    await expect(save({ id: page.id, slug: "hello", terms: { category: [news] } })).resolves.toBeDefined();
  });

  test("a url parent must be one of the page's terms", async () => {
    const news = await term("News");

    await expect(save({ slug: "hello", urlParentId: news, terms: {} })).rejects.toThrow(
      "The url parent must be one of the page's terms."
    );
  });

  test("the url parent's term cannot go while it stays the url parent", async () => {
    const news = await term("News");
    const page = await save({ slug: "hello", urlParentId: news });

    await expect(save({ id: page.id, slug: "hello", terms: { category: [] } })).rejects.toThrow(
      "The url parent must be one of the page's terms."
    );
  });
});
