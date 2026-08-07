import { afterAll, beforeEach, expect, test, vi } from "vitest";
import type { PageCursor } from "NextPress/db/queries/pageLookup";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createPage } = await import("NextPress/db/queries/pages");
const { getPagesForTerm, getPagesForTaxonomy } = await import("NextPress/db/queries/pageLookup");
const { pages } = await import("NextPress/db/schema/pages");
const { terms } = await import("NextPress/db/schema/terms");
const { addPageTerms } = await import("NextPress/db/queries/pageTerms");
const { pageTerms } = await import("NextPress/db/schema/pageTerms");
const { eq } = await import("drizzle-orm");
const { ServerException } = await import("NextPress/server-actions/ServerException");

const AUTHOR = "author";
const capabilities = { manage: "m", edit: "m", delete: "m", assign: "m" };

registerCorePageTypes();
nextpressRegistries.pageTypes.register(testAddon("shop", { pageTypes: [{ name: "post", slug: "post" }] }));
nextpressRegistries.taxonomies.register(
  testAddon("tax", {
    taxonomies: [
      { name: "category", slug: "category", pageTypes: ["page"], capabilities },
      { name: "tag", slug: "tag", pageTypes: ["page"], capabilities },
      { name: "topic", slug: "topic", pageTypes: ["page", "post"], capabilities },
    ],
  })
);

async function newTerm(taxonomy: string, slug: string, parentId?: number) {
  const [term] = await testDb
    .insert(terms)
    .values({ taxonomy, slug, title: slug, parentId: parentId ?? null })
    .returning();
  return term.id;
}

// `day` orders the pages: a later day is a newer page.
async function newPage(
  slug: string,
  termIds: number[],
  options: { status?: "draft" | "published"; day?: number; pageType?: string } = {}
) {
  const created = await createPage({
    slug,
    title: slug,
    content: [],
    authorId: AUTHOR,
    pageType: options.pageType ?? "page",
    status: options.status ?? "published",
  });
  const publishedAt = new Date(Date.UTC(2026, 0, options.day ?? 1));
  await testDb.update(pages).set({ publishedAt }).where(eq(pages.id, created.id));
  await addPageTerms(created.id, termIds);
  return created;
}

function slugs(result: { entries: { slug: string }[] }): string[] {
  return result.entries.map((entry) => entry.slug);
}

let root: number;
let child: number;
let grandchild: number;

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
  root = await newTerm("category", "root");
  child = await newTerm("category", "child", root);
  grandchild = await newTerm("category", "grandchild", child);
});

afterAll(closeTestDb);

test("sortByPageTermOrder true lists the pages assigned to the term itself, in the order of the term", async () => {
  await newPage("added-first", [root], { day: 1 });
  await newPage("added-second", [root], { day: 5 });
  await newPage("on-child", [child], { day: 3 });

  expect(slugs(await getPagesForTerm(root, false, undefined, true))).toEqual(["added-first", "added-second"]);
});

test("sortByPageTermOrder false lists one term by publish date, in both forms", async () => {
  await newPage("added-first", [root], { day: 1 });
  await newPage("added-second", [root], { day: 5 });
  await newPage("added-third", [root], { day: 3 });

  const offset = await getPagesForTerm(root, false, undefined, false);
  const seen = await walk((after) => getPagesForTerm(root, false, { perPage: 2, after }, false));

  expect(slugs(offset)).toEqual(["added-second", "added-third", "added-first"]);
  expect(offset.total).toBe(3);
  expect(seen).toEqual(["added-second", "added-third", "added-first"]);
});

test("the default is the publish date, and the descendants list ignores sortByPageTermOrder", async () => {
  await newPage("added-first", [root], { day: 1 });
  await newPage("added-second", [root], { day: 5 });

  expect(slugs(await getPagesForTerm(root))).toEqual(["added-second", "added-first"]);
  expect(slugs(await getPagesForTerm(root, false, undefined, true))).toEqual(["added-first", "added-second"]);
  expect(slugs(await getPagesForTerm(root, true, undefined, true))).toEqual(["added-second", "added-first"]);
});

test("two pages with the same place in a term come in page id order", async () => {
  const early = await newPage("early", [root], { day: 1 });
  const late = await newPage("late", [root], { day: 2 });
  await testDb.update(pageTerms).set({ sortOrder: "1" }).where(eq(pageTerms.termId, root));

  expect(early.id).toBeLessThan(late.id);
  expect(slugs(await getPagesForTerm(root, false, undefined, true))).toEqual(["early", "late"]);
});

test("a term list gives the total and follows page and perPage", async () => {
  for (const slug of ["a", "b", "c"]) await newPage(slug, [root]);

  const second = await getPagesForTerm(root, false, { page: 2, perPage: 2 }, true);

  expect(slugs(second)).toEqual(["c"]);
  expect(second.total).toBe(3);
});

test("the descendants list and the taxonomy list follow the publish date", async () => {
  await newPage("old-first", [root], { day: 1 });
  await newPage("new-second", [child], { day: 9 });

  expect(slugs(await getPagesForTerm(root, true))).toEqual(["new-second", "old-first"]);
  expect(slugs(await getPagesForTaxonomy("category"))).toEqual(["new-second", "old-first"]);
});

test("includeDescendants adds the pages of every descendant term", async () => {
  await newPage("a", [root], { day: 1 });
  await newPage("b", [child], { day: 2 });
  await newPage("c", [grandchild], { day: 3 });

  expect(slugs(await getPagesForTerm(root, true))).toEqual(["c", "b", "a"]);
  expect(slugs(await getPagesForTerm(child, true))).toEqual(["c", "b"]);
});

test("a page with two matched terms appears once", async () => {
  await newPage("both", [child, grandchild]);

  const result = await getPagesForTerm(root, true);

  expect(slugs(result)).toEqual(["both"]);
  expect(result.total).toBe(1);
});

test("a draft page with the term is left out", async () => {
  await newPage("draft", [root], { status: "draft" });

  expect((await getPagesForTerm(root)).entries).toEqual([]);
});

test("a missing term and a term of an undeclared taxonomy give nothing", async () => {
  const ghost = await newTerm("ghost", "ghost");
  await newPage("a", [ghost]);

  expect(await getPagesForTerm(9999)).toEqual({ entries: [], total: 0 });
  expect(await getPagesForTerm(ghost)).toEqual({ entries: [], total: 0 });
});

test("a taxonomy lists each page with at least one of its terms once", async () => {
  const tag = await newTerm("tag", "t");
  await newPage("one", [root, child], { day: 1 });
  await newPage("two", [grandchild], { day: 2 });
  await newPage("tagged", [tag], { day: 3 });
  await newPage("none", [], { day: 4 });

  const result = await getPagesForTaxonomy("category");

  expect(slugs(result)).toEqual(["two", "one"]);
  expect(result.total).toBe(2);
});

test("an undeclared taxonomy gives nothing", async () => {
  const ghost = await newTerm("ghost", "ghost");
  await newPage("a", [ghost]);

  expect(await getPagesForTaxonomy("ghost")).toEqual({ entries: [], total: 0 });
});

test("a page of a type the taxonomy does not list is left out", async () => {
  await newPage("listed", [root], { day: 1 });
  await newPage("unlisted", [root], { day: 2, pageType: "post" });

  expect(slugs(await getPagesForTerm(root))).toEqual(["listed"]);
  expect(slugs(await getPagesForTerm(root, true))).toEqual(["listed"]);
  expect(slugs(await getPagesForTerm(root, false, { after: undefined }))).toEqual(["listed"]);
  expect(slugs(await getPagesForTaxonomy("category"))).toEqual(["listed"]);
  expect(slugs(await getPagesForTaxonomy("category", { after: undefined }))).toEqual(["listed"]);
  expect((await getPagesForTerm(root)).total).toBe(1);
});

test("a taxonomy that lists two page types returns pages of both", async () => {
  const topic = await newTerm("topic", "topic");
  await newPage("a-page", [topic], { day: 1 });
  await newPage("a-post", [topic], { day: 2, pageType: "post" });

  expect(slugs(await getPagesForTerm(topic, false, undefined, true))).toEqual(["a-page", "a-post"]);
  expect(slugs(await getPagesForTaxonomy("topic"))).toEqual(["a-post", "a-page"]);
});

async function walk(
  fetchPage: (after: PageCursor | undefined) => Promise<{ entries: { slug: string }[]; hasMore: boolean; nextCursor?: PageCursor }>
): Promise<string[]> {
  const seen: string[] = [];
  let after: PageCursor | undefined;
  let hasMore = true;
  while (hasMore) {
    const result = await fetchPage(after);
    seen.push(...slugs(result));
    after = result.nextCursor;
    hasMore = result.hasMore;
  }
  return seen;
}

test("nextCursor walks a single term in the order of the term when sortByPageTermOrder is true", async () => {
  await newPage("a", [root], { day: 3 });
  await newPage("b", [root], { day: 1 });
  await newPage("c", [root], { day: 2 });

  const seen = await walk((after) => getPagesForTerm(root, false, { perPage: 2, after }, true));

  expect(seen).toEqual(["a", "b", "c"]);
});

test("nextCursor walks the descendants list and the taxonomy list by publish date", async () => {
  await newPage("old", [root], { day: 1 });
  await newPage("mid", [child], { day: 2 });
  await newPage("new", [grandchild], { day: 3 });

  const below = await walk((after) => getPagesForTerm(root, true, { perPage: 2, after }));
  const taxonomy = await walk((after) => getPagesForTaxonomy("category", { perPage: 2, after }));

  expect(below).toEqual(["new", "mid", "old"]);
  expect(taxonomy).toEqual(["new", "mid", "old"]);
});

test("a cursor of the wrong shape throws in each list", async () => {
  await newPage("a", [root]);
  const dateCursor = { publishedAt: new Date("2026-01-01"), id: 1 };
  const termCursor = { sortOrder: "1", id: 1 };

  await expect(getPagesForTerm(root, false, { after: dateCursor }, true)).rejects.toThrow(ServerException);
  await expect(getPagesForTerm(root, true, { after: termCursor })).rejects.toThrow(ServerException);
  await expect(getPagesForTaxonomy("category", { after: termCursor })).rejects.toThrow(ServerException);
});

test("both pagination forms work for both methods", async () => {
  await newPage("a", [root], { day: 1 });
  await newPage("b", [root], { day: 2 });
  await newPage("c", [root], { day: 3 });

  const term = await getPagesForTerm(root, false, { perPage: 2, after: undefined }, true);
  const taxonomy = await getPagesForTaxonomy("category", { page: 2, perPage: 2 });

  expect(term.hasMore).toBe(true);
  expect(slugs(term)).toEqual(["a", "b"]);
  expect(slugs(taxonomy)).toEqual(["a"]);
  expect(taxonomy.total).toBe(3);
});
