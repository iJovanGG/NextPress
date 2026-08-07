import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { registerCorePageTypes } from "../../tests/helpers/testAddon";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createPage } = await import("NextPress/db/queries/pages");
const { replacePageTerms } = await import("NextPress/db/queries/pageTerms");
const { terms } = await import("NextPress/db/schema/terms");
const { pageTerms } = await import("NextPress/db/schema/pageTerms");
const { eq } = await import("drizzle-orm");

const AUTHOR = "author";

registerCorePageTypes();

async function newTerm(taxonomy: string, slug: string) {
  const [term] = await testDb.insert(terms).values({ taxonomy, slug, title: slug }).returning();
  return term.id;
}

async function newPage(slug: string) {
  const created = await createPage({ slug, title: slug, content: [], authorId: AUTHOR, pageType: "page" });
  return created.id;
}

async function rowsOf(pageId: number) {
  return testDb.select().from(pageTerms).where(eq(pageTerms.pageId, pageId));
}

function sortOrderOf(rows: { termId: number; sortOrder: string }[], termId: number): number {
  return Number(rows.find((row) => row.termId === termId)?.sortOrder);
}

let first: number;
let second: number;
let third: number;

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
  first = await newTerm("category", "first");
  second = await newTerm("category", "second");
  third = await newTerm("category", "third");
});

afterAll(closeTestDb);

test("the first page of a term gets 1 and the next page goes last", async () => {
  const pageA = await newPage("a");
  const pageB = await newPage("b");

  await replacePageTerms(pageA, "category", [first]);
  await replacePageTerms(pageB, "category", [first]);

  expect(sortOrderOf(await rowsOf(pageA), first)).toBe(1);
  expect(sortOrderOf(await rowsOf(pageB), first)).toBe(2);
});

test("a term keeps its own count of places", async () => {
  const pageA = await newPage("a");
  const pageB = await newPage("b");

  await replacePageTerms(pageA, "category", [first]);
  await replacePageTerms(pageB, "category", [second]);

  expect(sortOrderOf(await rowsOf(pageB), second)).toBe(1);
});

test("a kept term keeps its row, a removed term goes and an added term comes", async () => {
  const pageId = await newPage("a");
  await replacePageTerms(pageId, "category", [first, second]);
  const before = await rowsOf(pageId);

  await replacePageTerms(pageId, "category", [first, third]);

  const after = await rowsOf(pageId);
  expect(after.map((row) => row.termId).sort()).toEqual([first, third].sort());
  expect(after.find((row) => row.termId === first)?.id).toBe(before.find((row) => row.termId === first)?.id);
});

test("a save with the same terms changes no row", async () => {
  const pageId = await newPage("a");
  await replacePageTerms(pageId, "category", [first, second]);
  const before = await rowsOf(pageId);

  await replacePageTerms(pageId, "category", [second, first]);

  expect(await rowsOf(pageId)).toEqual(before);
});

test("an emptied taxonomy removes its rows only", async () => {
  const pageId = await newPage("a");
  const tag = await newTerm("tag", "tagged");
  await replacePageTerms(pageId, "category", [first]);
  await replacePageTerms(pageId, "tag", [tag]);

  await replacePageTerms(pageId, "category", []);

  expect((await rowsOf(pageId)).map((row) => row.termId)).toEqual([tag]);
});
