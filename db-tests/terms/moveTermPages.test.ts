import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createPage } = await import("NextPress/db/queries/pages");
const { listTermPagesForOrder, moveTermPages } = await import("NextPress/db/queries/termPageOrder");
const { pages } = await import("NextPress/db/schema/pages");
const { pageTerms } = await import("NextPress/db/schema/pageTerms");
const { terms } = await import("NextPress/db/schema/terms");
const { eq } = await import("drizzle-orm");
const { ServerException } = await import("NextPress/server-actions/ServerException");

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

async function newPage(
  title: string,
  termId: number,
  sortOrder: string,
  options: { trash?: boolean; pageType?: string } = {}
) {
  const created = await createPage({
    slug: title.toLowerCase(),
    title,
    content: [],
    authorId: AUTHOR,
    pageType: options.pageType ?? "page",
    status: "published",
  });
  if (options.trash) {
    await testDb.update(pages).set({ status: "trash" }).where(eq(pages.id, created.id));
  }
  await testDb.insert(pageTerms).values({ pageId: created.id, termId, sortOrder });
}

let term: number;
let ids: Record<string, number>;

async function listed() {
  return listTermPagesForOrder({ termId: term, page: 1, perPage: 100 });
}

async function order(): Promise<string[]> {
  return (await listed()).entries.map((entry) => entry.title);
}

async function valueOf(title: string): Promise<string | undefined> {
  return (await listed()).entries.find((entry) => entry.title === title)?.sortOrder;
}

// Pages A to E take the places 1 to 5 of the term.
async function seedFive() {
  for (const [place, title] of ["A", "B", "C", "D", "E"].entries()) {
    await newPage(title, term, String(place + 1));
  }
  ids = Object.fromEntries((await listed()).entries.map((entry) => [entry.title, entry.pageTermId]));
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
  term = await newTerm("news");
  await seedFive();
});

afterAll(closeTestDb);

test("one page goes directly after its anchor, halfway to the next page", async () => {
  await moveTermPages(term, [{ anchorPageTermId: ids.A, pageTermIds: [ids.D] }]);

  expect(await order()).toEqual(["A", "D", "B", "C", "E"]);
  expect(await valueOf("D")).toBe("1.5");
});

test("several pages in one gap share it in equal parts", async () => {
  await moveTermPages(term, [{ anchorPageTermId: ids.A, pageTermIds: [ids.C, ids.D, ids.E] }]);

  expect(await order()).toEqual(["A", "C", "D", "E", "B"]);
  expect([await valueOf("C"), await valueOf("D"), await valueOf("E")]).toEqual(["1.25", "1.5", "1.75"]);
});

test("a run without an anchor goes to the top of the term", async () => {
  await moveTermPages(term, [{ anchorPageTermId: null, pageTermIds: [ids.D, ids.E] }]);

  expect(await order()).toEqual(["D", "E", "A", "B", "C"]);
});

test("a run after the last page goes to the end of the term", async () => {
  await moveTermPages(term, [{ anchorPageTermId: ids.E, pageTermIds: [ids.A, ids.B] }]);

  expect(await order()).toEqual(["C", "D", "E", "A", "B"]);
  expect(await valueOf("A")).toBe("6");
});

test("two runs in one call each use the pages that stay as their bounds", async () => {
  await moveTermPages(term, [
    { anchorPageTermId: ids.A, pageTermIds: [ids.D] },
    { anchorPageTermId: ids.C, pageTermIds: [ids.B] },
  ]);

  expect(await order()).toEqual(["A", "D", "C", "B", "E"]);
});

test("a trashed page is the next page, so the moved page lands before it", async () => {
  await newPage("Gone", term, "1.5", { trash: true });

  await moveTermPages(term, [{ anchorPageTermId: ids.A, pageTermIds: [ids.E] }]);

  expect(await valueOf("E")).toBe("1.25");
});

test("a page of another page type is the next page, so the moved page lands before it", async () => {
  await newPage("Other", term, "1.5", { pageType: "post" });

  await moveTermPages(term, [{ anchorPageTermId: ids.A, pageTermIds: [ids.E] }]);

  expect(await valueOf("E")).toBe("1.25");
});

test("an anchor that is not in the term throws and writes nothing", async () => {
  const other = await newTerm("other");
  await newPage("Elsewhere", other, "1");
  const elsewhere = (await listTermPagesForOrder({ termId: other, page: 1, perPage: 10 })).entries[0];

  await expect(
    moveTermPages(term, [{ anchorPageTermId: elsewhere.pageTermId, pageTermIds: [ids.D] }])
  ).rejects.toBeInstanceOf(ServerException);
  expect(await order()).toEqual(["A", "B", "C", "D", "E"]);
});

test("a moved page that is not in the term throws and writes nothing", async () => {
  await expect(
    moveTermPages(term, [{ anchorPageTermId: ids.A, pageTermIds: [999999] }])
  ).rejects.toBeInstanceOf(ServerException);
  expect(await order()).toEqual(["A", "B", "C", "D", "E"]);
});

test("an anchor that is also a moved page throws and writes nothing", async () => {
  await expect(
    moveTermPages(term, [
      { anchorPageTermId: ids.A, pageTermIds: [ids.D] },
      { anchorPageTermId: ids.D, pageTermIds: [ids.E] },
    ])
  ).rejects.toBeInstanceOf(ServerException);
  expect(await order()).toEqual(["A", "B", "C", "D", "E"]);
});

test("a page moved twice throws and writes nothing", async () => {
  await expect(
    moveTermPages(term, [
      { anchorPageTermId: ids.A, pageTermIds: [ids.D] },
      { anchorPageTermId: ids.B, pageTermIds: [ids.D] },
    ])
  ).rejects.toBeInstanceOf(ServerException);
  expect(await order()).toEqual(["A", "B", "C", "D", "E"]);
});
