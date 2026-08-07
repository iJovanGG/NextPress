import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createPage } = await import("NextPress/db/queries/pages");
const { listTermPagesForOrder } = await import("NextPress/db/queries/termPageOrder");
const { pages } = await import("NextPress/db/schema/pages");
const { pageTerms } = await import("NextPress/db/schema/pageTerms");
const { terms } = await import("NextPress/db/schema/terms");
const { eq } = await import("drizzle-orm");

const AUTHOR = "author";
const capabilities = { manage: "m", edit: "m", delete: "m", assign: "m" };

registerCorePageTypes();
nextpressRegistries.pageTypes.register(testAddon("shop", { pageTypes: [{ name: "post", slug: "post" }] }));
nextpressRegistries.taxonomies.register(
  testAddon("tax", {
    taxonomies: [{ name: "category", slug: "category", pageTypes: ["page", "post"], capabilities }],
  })
);

async function newTerm(slug: string) {
  const [term] = await testDb
    .insert(terms)
    .values({ taxonomy: "category", slug, title: slug })
    .returning();
  return term.id;
}

// `sortOrder` is the page's place in the term, so tests choose the order directly.
async function newPage(
  title: string,
  termId: number,
  sortOrder: string,
  options: { status?: "draft" | "published" | "trash"; pageType?: string } = {}
) {
  const created = await createPage({
    slug: title.toLowerCase().replace(/\s+/g, "-"),
    title,
    content: [],
    authorId: AUTHOR,
    pageType: options.pageType ?? "page",
    status: options.status === "trash" ? "draft" : (options.status ?? "published"),
  });
  if (options.status === "trash") {
    await testDb.update(pages).set({ status: "trash" }).where(eq(pages.id, created.id));
  }
  await testDb.insert(pageTerms).values({ pageId: created.id, termId, sortOrder });
  return created;
}

function titles(result: { entries: { title: string }[] }): string[] {
  return result.entries.map((entry) => entry.title);
}

let term: number;

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
  term = await newTerm("news");
});

afterAll(closeTestDb);

test("lists the pages of the term in the order of the term, with the fields of an entry", async () => {
  const other = await newTerm("other");
  const third = await newPage("Third", term, "3");
  await newPage("First", term, "1");
  await newPage("Second", term, "2.5");
  await newPage("Elsewhere", other, "0");

  const result = await listTermPagesForOrder({ termId: term, page: 1, perPage: 20 });

  expect(titles(result)).toEqual(["First", "Second", "Third"]);
  expect(result.total).toBe(3);
  expect(result.entries[2]).toMatchObject({
    pageId: third.id,
    title: "Third",
    pageType: "page",
    status: "published",
    sortOrder: "3",
  });
  expect(typeof result.entries[2].pageTermId).toBe("number");
});

test("leaves out trashed pages and keeps every other status", async () => {
  await newPage("Live", term, "1");
  await newPage("Draft", term, "2", { status: "draft" });
  await newPage("Gone", term, "3", { status: "trash" });

  const result = await listTermPagesForOrder({ termId: term, page: 1, perPage: 20 });

  expect(titles(result)).toEqual(["Live", "Draft"]);
  expect(result.total).toBe(2);
});

test("filters by page type", async () => {
  await newPage("A page", term, "1");
  await newPage("A post", term, "2", { pageType: "post" });

  const result = await listTermPagesForOrder({ termId: term, pageType: "post", page: 1, perPage: 20 });

  expect(titles(result)).toEqual(["A post"]);
  expect(result.total).toBe(1);
});

test("filters by title text of 3 characters or more, and ignores a shorter text", async () => {
  await newPage("Red apple", term, "1");
  await newPage("Green pear", term, "2");

  const found = await listTermPagesForOrder({ termId: term, title: " APP ", page: 1, perPage: 20 });
  expect(titles(found)).toEqual(["Red apple"]);

  const short = await listTermPagesForOrder({ termId: term, title: "ap", page: 1, perPage: 20 });
  expect(titles(short)).toEqual(["Red apple", "Green pear"]);
});

test("pages by number, returns the total and the entry above the screen", async () => {
  for (let place = 1; place <= 5; place++) await newPage(`Page ${place}`, term, String(place));

  const first = await listTermPagesForOrder({ termId: term, page: 1, perPage: 2 });
  expect(titles(first)).toEqual(["Page 1", "Page 2"]);
  expect(first.total).toBe(5);
  expect(first.above).toBeUndefined();

  const second = await listTermPagesForOrder({ termId: term, page: 2, perPage: 2 });
  expect(titles(second)).toEqual(["Page 3", "Page 4"]);
  expect(second.above).toEqual(first.entries[1]);

  const last = await listTermPagesForOrder({ termId: term, page: 3, perPage: 2 });
  expect(titles(last)).toEqual(["Page 5"]);
  expect(last.above).toEqual(second.entries[1]);
});

test("a page number beyond the last page has no entries and the same total", async () => {
  await newPage("Only", term, "1");

  const result = await listTermPagesForOrder({ termId: term, page: 4, perPage: 2 });

  expect(result.entries).toEqual([]);
  expect(result.total).toBe(1);
});
