import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, truncateAll } from "../client";
import { registerCorePageTypes } from "../../tests/helpers/testAddon";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createPage } = await import("NextPress/db/queries/pages");
const { getPageById } = await import("NextPress/db/queries/pageLookup");

const AUTHOR = "author";

function newPage(status: "draft" | "published" | "trash", pageType = "page") {
  return createPage({ slug: `${status}-${pageType}`, content: [], authorId: AUTHOR, pageType, status });
}

registerCorePageTypes();

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("a published page of a declared type is returned in full", async () => {
  const page = await newPage("published");

  const found = await getPageById(page.id);

  expect(found?.id).toBe(page.id);
  expect(found?.content).toEqual([]);
  expect(found?.publishedAt).toBeInstanceOf(Date);
});

test.each(["draft", "trash"] as const)("a %s page gives null", async (status) => {
  const page = await newPage(status);

  expect(await getPageById(page.id)).toBeNull();
});

test("a page of an undeclared type gives null", async () => {
  const page = await newPage("published", "gone");

  expect(await getPageById(page.id)).toBeNull();
});

test("an ID that does not exist gives null", async () => {
  expect(await getPageById(9999)).toBeNull();
});
