import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

vi.mock("NextPress/db/queries/termLookup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("NextPress/db/queries/termLookup")>();
  return { ...actual, listTermsOfPages: vi.fn(actual.listTermsOfPages) };
});

const { listTermsOfPages } = await import("NextPress/db/queries/termLookup");
const { createPage } = await import("NextPress/db/queries/pages");
const {
  getPageById,
  getPagesByPageType,
  searchPagesByTitle,
  getPagesForTerm,
  getPagesForTaxonomy,
} = await import("NextPress/db/queries/pageLookup");
const { addPageTerms } = await import("NextPress/db/queries/pageTerms");
const { addRoute } = await import("NextPress/db/queries/routes");
const { terms } = await import("NextPress/db/schema/terms");
const { eq } = await import("drizzle-orm");

const AUTHOR = "author";
const capabilities = { manage: "m", edit: "m", delete: "m", assign: "m" };

registerCorePageTypes();
nextpressRegistries.pageTypes.register(testAddon("shop", { pageTypes: [{ name: "post", slug: "post" }] }));
nextpressRegistries.taxonomies.register(
  testAddon("tax", {
    taxonomies: [
      { name: "category", slug: "category", pageTypes: ["page"], capabilities },
      { name: "topic", slug: "topic", pageTypes: ["page", "post"], capabilities },
      { name: "postonly", slug: "postonly", pageTypes: ["post"], capabilities },
    ],
  })
);

async function newTerm(taxonomy: string, slug: string, parentId?: number) {
  const [term] = await testDb
    .insert(terms)
    .values({ taxonomy, slug, title: `T ${slug}`, parentId: parentId ?? null })
    .returning();
  return term.id;
}

async function newPage(slug: string, termIds: number[], pageType = "page") {
  const created = await createPage({
    slug,
    title: slug,
    content: [],
    authorId: AUTHOR,
    pageType,
    status: "published",
  });
  await addPageTerms(created.id, termIds);
  return created;
}

function termSlugs(entry: { terms?: Record<string, { slug: string }[]> }, taxonomy: string): string[] | undefined {
  return entry.terms?.[taxonomy]?.map((term) => term.slug);
}

let news: number;
let sport: number;
let topic: number;

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
  news = await newTerm("category", "news");
  sport = await newTerm("category", "sport", news);
  topic = await newTerm("topic", "topic");
});

afterAll(closeTestDb);

test("one taxonomy name adds a terms prop keyed by that name, in tree order", async () => {
  await newPage("a", [sport, news]);

  const [entry] = (await getPagesByPageType("page", { includeTaxonomyTerms: "category" })).entries;

  expect(Object.keys(entry.terms ?? {})).toEqual(["category"]);
  expect(termSlugs(entry, "category")).toEqual(["news", "sport"]);
});

test("an array adds one key for each taxonomy", async () => {
  await newPage("a", [news, topic]);

  const [entry] = (await getPagesByPageType("page", { includeTaxonomyTerms: ["category", "topic"] })).entries;

  expect(termSlugs(entry, "category")).toEqual(["news"]);
  expect(termSlugs(entry, "topic")).toEqual(["topic"]);
});

test("a term holds the NpTerm fields", async () => {
  await newPage("a", [news]);
  const routeId = await addRoute(null, "news", "term:category", news);
  await testDb.update(terms).set({ routeId }).where(eq(terms.id, news));

  const [entry] = (await getPagesByPageType("page", { includeTaxonomyTerms: "category" })).entries;

  expect(entry.terms?.category).toEqual([
    { id: news, taxonomy: "category", parentId: null, title: "T news", slug: "news", termOptions: {}, urlPath: "news" },
  ]);
});

test("an unregistered taxonomy, an unlisted page type and an unused taxonomy give an empty array", async () => {
  await newPage("a", [news]);

  const [entry] = (
    await getPagesByPageType("page", { includeTaxonomyTerms: ["ghost", "postonly", "topic"] })
  ).entries;

  expect(entry.terms).toEqual({ ghost: [], postonly: [], topic: [] });
});

test("a term of a taxonomy that does not list the page type is left out", async () => {
  const onlyPosts = await newTerm("postonly", "p");
  await newPage("a", [news, onlyPosts]);

  const [entry] = (await getPagesByPageType("page", { includeTaxonomyTerms: ["category", "postonly"] })).entries;

  expect(entry.terms).toEqual({ category: expect.any(Array), postonly: [] });
});

test("without the param there is no terms prop", async () => {
  await newPage("a", [news]);

  const [entry] = (await getPagesByPageType("page")).entries;

  expect("terms" in entry).toBe(false);
});

test("each page gets its own terms", async () => {
  await newPage("a", [news]);
  await newPage("b", [sport]);
  await newPage("c", []);

  const entries = (await getPagesByPageType("page", { includeTaxonomyTerms: "category" })).entries;
  const bySlug = Object.fromEntries(entries.map((entry) => [entry.slug, termSlugs(entry, "category")]));

  expect(bySlug).toEqual({ a: ["news"], b: ["sport"], c: [] });
});

test("getPageById takes the param", async () => {
  const page = await newPage("a", [news]);

  expect(termSlugs((await getPageById(page.id, "category"))!, "category")).toEqual(["news"]);
  expect("terms" in (await getPageById(page.id))!).toBe(false);
});

test("every list method takes the param, in both pagination forms", async () => {
  await newPage("a", [news]);
  const include = { includeTaxonomyTerms: "category" };
  const keyset = { ...include, after: undefined };

  const results = [
    await getPagesByPageType("page", include),
    await getPagesByPageType("page", keyset),
    await getPagesForTerm(news, false, include),
    await getPagesForTerm(news, false, keyset),
    await getPagesForTerm(news, true, include),
    await getPagesForTerm(news, false, keyset, false),
    await getPagesForTaxonomy("category", include),
    await getPagesForTaxonomy("category", keyset),
  ];

  for (const result of results) {
    expect(termSlugs(result.entries[0], "category")).toEqual(["news"]);
  }
});

test("searchPagesByTitle takes the param", async () => {
  await newPage("alpha", [news]);

  const [entry] = (await searchPagesByTitle("alp", undefined, { includeTaxonomyTerms: "category" })).entries;

  expect(termSlugs(entry, "category")).toEqual(["news"]);
});

test("the order, the cursor and the total are the same as without the param", async () => {
  for (const slug of ["a", "b", "c"]) await newPage(slug, [news]);

  const plain = await getPagesForTerm(news, false, { page: 1, perPage: 2 });
  const withTerms = await getPagesForTerm(news, false, { page: 1, perPage: 2, includeTaxonomyTerms: "category" });
  const plainKeyset = await getPagesForTerm(news, false, { perPage: 2, after: undefined });
  const termsKeyset = await getPagesForTerm(news, false, {
    perPage: 2,
    after: undefined,
    includeTaxonomyTerms: "category",
  });

  expect(withTerms.total).toBe(plain.total);
  expect(withTerms.entries.map((entry) => entry.id)).toEqual(plain.entries.map((entry) => entry.id));
  expect(termsKeyset.hasMore).toBe(plainKeyset.hasMore);
  expect(termsKeyset.nextCursor).toEqual(plainKeyset.nextCursor);
});

test("a list of many pages loads the terms with one query", async () => {
  for (const slug of ["a", "b", "c"]) await newPage(slug, [news]);
  vi.mocked(listTermsOfPages).mockClear();

  await getPagesByPageType("page", { includeTaxonomyTerms: ["category", "topic"] });

  expect(listTermsOfPages).toHaveBeenCalledTimes(1);
});

test("an empty result stays empty", async () => {
  expect(await getPagesByPageType("page", { includeTaxonomyTerms: "category" })).toEqual({ entries: [], total: 0 });
});
