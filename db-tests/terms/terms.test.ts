import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, testDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The tree_path trigger, the ltree subtree moves and the route rows only exist
// in Postgres.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const {
  createTerm,
  deleteTerm,
  findTerm,
  listTermOptions,
  listTermsPaged,
  updateTerm,
} = await import("NextPress/db/queries/terms");
const { addTaxonomyRoute, findCanonicalRoute, lookupRoute } = await import(
  "NextPress/db/queries/routes"
);
const { replaceMenu } = await import("NextPress/db/queries/menus");
const { resolveRoute } = await import("NextPress/routing/resolveRoute");
const { terms } = await import("NextPress/db/schema/terms");

// Every taxonomy needs its root, as activation creates it.
beforeEach(async () => {
  await truncateAll();
  await addTaxonomyRoute("category", "category", "Categories");
  await addTaxonomyRoute("tag", "tag", "Tags");
});
afterAll(closeTestDb);

const category = { name: "category" };
const tag = { name: "tag" };

async function create(
  taxonomy: typeof category,
  title: string,
  parentId: number | null = null,
  slug = ""
): Promise<number> {
  const result = await createTerm(taxonomy, { title, slug, parentId });
  if ("error" in result) throw new Error(result.error);
  return result.id;
}

async function pathOf(id: number): Promise<string | undefined> {
  return (await findTerm(id))?.treePath;
}

async function urlOf(id: number): Promise<string | undefined> {
  return (await findCanonicalRoute("taxonomy:category", id))?.urlPath;
}

async function routeTypesAt(url: string): Promise<string[]> {
  return (await lookupRoute(url.split("/"))).map((row) => row.routeType);
}

test("the trigger builds tree_path from the parent", async () => {
  const news = await create(category, "News");
  const local = await create(category, "Local", news);

  expect(await pathOf(news)).toBe(`${news}`);
  expect(await pathOf(local)).toBe(`${news}.${local}`);
});

test("a term's url sits under its parent term's url", async () => {
  const news = await create(category, "News");
  const local = await create(category, "Local", news);

  expect(await urlOf(news)).toBe("category/news");
  expect(await urlOf(local)).toBe("category/news/local");
  expect((await findCanonicalRoute("taxonomy:category", news))?.label).toBe("News");
});

async function routeIdOf(id: number): Promise<number | null> {
  const [row] = await testDb.select({ routeId: terms.routeId }).from(terms).where(eq(terms.id, id));
  return row.routeId;
}

async function optionsOf(id: number): Promise<Record<string, unknown>> {
  const [row] = await testDb.select({ options: terms.termOptions }).from(terms).where(eq(terms.id, id));
  return row.options;
}

test("term options are stored by their declaration and survive a save without options", async () => {
  nextpressRegistries.taxonomies.register(
    testAddon("opt", {
      taxonomies: [{ ...category, slug: "category", pageTypes: [], capabilities: {} as never }],
      termOptions: [{ taxonomy: "category", key: "opt:color", type: "text", maxLength: 7 }],
    })
  );

  try {
    const created = await createTerm(category, {
      title: "A",
      slug: "",
      parentId: null,
      options: { "opt:color": "#fff", "opt:sneaky": "x" },
    });
    if ("error" in created) throw new Error(created.error);
    expect(await optionsOf(created.id)).toEqual({ "opt:color": "#fff" });

    await testDb.update(terms).set({ termOptions: { "opt:color": "#fff", "gone:x": 1 } }).where(eq(terms.id, created.id));
    await updateTerm(category, created.id, { title: "A", slug: "a", parentId: null });
    expect(await optionsOf(created.id)).toEqual({ "opt:color": "#fff", "gone:x": 1 });

    await updateTerm(category, created.id, { title: "A", slug: "a", parentId: null, options: { "opt:color": "#123" } });
    expect(await optionsOf(created.id)).toEqual({ "opt:color": "#123", "gone:x": 1 });

    const refused = await updateTerm(category, created.id, {
      title: "A",
      slug: "a",
      parentId: null,
      options: { "opt:color": "too long a value" },
    });
    expect(refused).toHaveProperty("error");
    expect((await optionsOf(created.id))["opt:color"]).toBe("#123");
  } finally {
    nextpressRegistries.taxonomies.unregisterAddon("plugin:opt");
  }
});

test("a term's routeId is its canonical route, before and after a move", async () => {
  const a = await create(category, "A");
  const b = await create(category, "B");
  const canonical = await findCanonicalRoute("taxonomy:category", b);
  expect(await routeIdOf(b)).toBe(canonical?.id);

  await updateTerm(category, b, { title: "B", slug: "b", parentId: a });

  expect(await routeIdOf(b)).toBe(canonical?.id);
});

test("a slug is unique per taxonomy and gets a suffix", async () => {
  const first = await create(category, "News");
  const second = await create(category, "News");
  const other = await create(tag, "News");

  const slugs = await Promise.all([first, second, other].map((id) => findTerm(id)));
  expect(slugs.map((row) => row?.slug)).toEqual(["news", "news-2", "news"]);
});

test("a move rewrites the subtree and refuses a descendant parent", async () => {
  const a = await create(category, "A");
  const b = await create(category, "B", a);
  const c = await create(category, "C", b);
  const d = await create(category, "D");

  expect(await updateTerm(category, a, { title: "A", slug: "a", parentId: c })).toEqual({
    error: "An item cannot move under itself or its own children.",
  });

  await updateTerm(category, b, { title: "B", slug: "b", parentId: d });
  expect(await pathOf(b)).toBe(`${d}.${b}`);
  expect(await pathOf(c)).toBe(`${d}.${b}.${c}`);
});

test("a parent change moves the url of the term and its children, with redirects", async () => {
  const a = await create(category, "A");
  const b = await create(category, "B", a);
  const c = await create(category, "C", b);
  const d = await create(category, "D");

  await updateTerm(category, b, { title: "B", slug: "b", parentId: d });

  expect(await urlOf(b)).toBe("category/d/b");
  expect(await urlOf(c)).toBe("category/d/b/c");
  expect(await routeTypesAt("category/a/b")).toEqual(["redirect"]);
  expect(await routeTypesAt("category/a/b/c")).toEqual(["redirect"]);
});

test("a parent change names the menus that link to a moved child", async () => {
  const a = await create(category, "A");
  const b = await create(category, "B", a);
  const c = await create(category, "C", b);
  const d = await create(category, "D");
  const childRoute = await findCanonicalRoute("taxonomy:category", c);
  await replaceMenu("primary", [
    { label: "C", routeId: childRoute!.id, functionName: null, customUrl: null, openInNewTab: false, children: [] },
  ]);

  const result = await updateTerm(category, b, { title: "B", slug: "b", parentId: d });

  expect(result).toEqual({ id: b, menuNames: ["primary"] });
});

test("a move to the top level puts the url under the taxonomy root", async () => {
  const a = await create(category, "A");
  const b = await create(category, "B", a);

  await updateTerm(category, b, { title: "B", slug: "b", parentId: null });

  expect(await urlOf(b)).toBe("category/b");
});

test("a slug change moves the route, redirects, and names the menus", async () => {
  const news = await create(category, "News");
  const route = await findCanonicalRoute("taxonomy:category", news);
  await replaceMenu("primary", [
    { label: "News", routeId: route!.id, functionName: null, customUrl: null, openInNewTab: false, children: [] },
  ]);

  const result = await updateTerm(category, news, { title: "News", slug: "latest", parentId: null });

  expect(result).toEqual({ id: news, menuNames: ["primary"] });
  expect((await lookupRoute(["category", "news"])).map((row) => row.routeType)).toEqual(["redirect"]);
});

test("a delete moves the children up and removes the route", async () => {
  const a = await create(category, "A");
  const b = await create(category, "B", a);
  const c = await create(category, "C", b);
  const route = await findCanonicalRoute("taxonomy:category", b);
  await replaceMenu("primary", [
    { label: "B", routeId: route!.id, functionName: null, customUrl: null, openInNewTab: false, children: [] },
  ]);

  expect(await deleteTerm(category, b, true)).toEqual({ id: b, menuNames: ["primary"] });

  expect(await findTerm(b)).toBeUndefined();
  expect((await findTerm(c))?.parentId).toBe(a);
  expect(await pathOf(c)).toBe(`${a}.${c}`);
  expect(await findCanonicalRoute("taxonomy:category", b)).toBeUndefined();
  expect(await lookupRoute(["category", "a", "b"])).toEqual([]);
  expect(await urlOf(c)).toBe("category/a/c");
  expect(await routeTypesAt("category/a/b/c")).toEqual(["redirect"]);
});

test("a delete without redirects leaves the children's old urls empty", async () => {
  const a = await create(category, "A");
  const b = await create(category, "B", a);
  const c = await create(category, "C", b);

  await deleteTerm(category, b, false);

  expect(await urlOf(c)).toBe("category/a/c");
  expect(await lookupRoute(["category", "a", "b", "c"])).toEqual([]);
});

test("the list orders by tree with a depth, or by title", async () => {
  const z = await create(category, "Z");
  await create(category, "A", z);

  const tree = await listTermsPaged({ taxonomyName: "category", sortKey: "tree" });
  expect(tree.listings.map((listing) => [listing.title, listing.depth])).toEqual([["Z", 0], ["A", 1]]);

  const byTitle = await listTermsPaged({ taxonomyName: "category", sortKey: "title" });
  expect(byTitle.listings.map((listing) => listing.title)).toEqual(["A", "Z"]);
  expect(byTitle.total).toBe(2);
});

test("a term url gives no page in this slice", async () => {
  await create(category, "News");

  expect(await resolveRoute(["category", "news"])).toBeUndefined();
  expect(await resolveRoute(["category"])).toBeUndefined();
  expect((await testDb.select().from(terms).where(eq(terms.slug, "news"))).length).toBe(1);
});

test("term options page the tree with depths, and a search by title with none", async () => {
  const z = await create(category, "Z");
  await create(category, "A", z);
  for (let n = 0; n < 15; n += 1) await create(category, `T${String(n).padStart(2, "0")}`);
  const taxonomy = { name: "category", slug: "category" };

  const first = await listTermOptions(taxonomy, { page: 1 });
  expect(first.options).toHaveLength(15);
  expect(first.options.slice(0, 2).map((option) => [option.label, option.depth, option.urlPath])).toEqual([
    ["Z", 0, "category/z"],
    ["A", 1, "category/z/a"],
  ]);
  expect(first.hasMore).toBe(true);
  expect(await listTermOptions(taxonomy, { page: 2 })).toMatchObject({ hasMore: false });

  const found = await listTermOptions(taxonomy, { search: "a", page: 1 });
  expect(found.options.map((option) => [option.label, option.depth])).toEqual([["A", 0]]);
});

test("a term option's url is its route's, not one built from the slugs", async () => {
  await create(category, "News");
  await addTaxonomyRoute("topics", "category", "Categories");

  const { options } = await listTermOptions({ name: "category", slug: "category" }, { page: 1 });

  expect(options.map((option) => option.urlPath)).toEqual(["topics/news"]);
});
