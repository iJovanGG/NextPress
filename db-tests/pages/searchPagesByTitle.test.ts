import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createPage } = await import("NextPress/db/queries/pages");
const { searchPagesByTitle } = await import("NextPress/db/queries/pageLookup");
const { ServerException } = await import("NextPress/server-actions/ServerException");

const AUTHOR = "author";

registerCorePageTypes();
nextpressRegistries.pageTypes.register(testAddon("blog", { pageTypes: [{ name: "post", slug: "post" }] }));

let counter = 0;
function newPage(title: string, options: { status?: "draft" | "published"; pageType?: string } = {}) {
  counter += 1;
  return createPage({
    slug: `s${counter}`,
    title,
    content: [],
    authorId: AUTHOR,
    pageType: options.pageType ?? "page",
    status: options.status ?? "published",
  });
}

function titles(result: { entries: { title: string }[] }): string[] {
  return result.entries.map((entry) => entry.title).sort();
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("the text matches anywhere in the title, whatever the letter case", async () => {
  await newPage("A Short Guide");
  await newPage("Guidelines");
  await newPage("Other");

  expect(titles(await searchPagesByTitle("gUIde"))).toEqual(["A Short Guide", "Guidelines"]);
});

test("leading and trailing spaces are trimmed", async () => {
  await newPage("A Short Guide");

  expect(titles(await searchPagesByTitle("  guide  "))).toEqual(["A Short Guide"]);
});

test("a text under 3 characters throws, also when spaces fill it", async () => {
  await expect(searchPagesByTitle("ab")).rejects.toBeInstanceOf(ServerException);
  await expect(searchPagesByTitle("  ab  ")).rejects.toBeInstanceOf(ServerException);
});

test("% and _ in the text match themselves only", async () => {
  await newPage("100% sure");
  await newPage("1000 sure");
  await newPage("a_b c");
  await newPage("axb c");

  expect(titles(await searchPagesByTitle("100%"))).toEqual(["100% sure"]);
  expect(titles(await searchPagesByTitle("a_b"))).toEqual(["a_b c"]);
});

test("the type filter limits the search; an omitted filter means all; an empty array means none", async () => {
  await newPage("Guide one");
  await newPage("Guide two", { pageType: "post" });
  await newPage("Guide three", { pageType: "gone" });

  expect(titles(await searchPagesByTitle("guide", "post"))).toEqual(["Guide two"]);
  expect(titles(await searchPagesByTitle("guide", ["page", "post"]))).toEqual(["Guide one", "Guide two"]);
  expect(titles(await searchPagesByTitle("guide"))).toEqual(["Guide one", "Guide two"]);
  expect(await searchPagesByTitle("guide", [])).toEqual({ entries: [], total: 0 });
});

test("only published pages match", async () => {
  await newPage("Guide draft", { status: "draft" });

  expect((await searchPagesByTitle("guide")).entries).toEqual([]);
});

test("nextCursor walks every match once", async () => {
  for (const title of ["Guide a", "Guide b", "Guide c"]) await newPage(title);

  const first = await searchPagesByTitle("guide", undefined, { perPage: 2, after: undefined });
  const second = await searchPagesByTitle("guide", undefined, { perPage: 2, after: first.nextCursor });

  expect(first.hasMore).toBe(true);
  expect([...titles(first), ...titles(second)].sort()).toEqual(["Guide a", "Guide b", "Guide c"]);
  expect(second.hasMore).toBe(false);
  expect(second.nextCursor).toBeUndefined();
});

test("both pagination forms work", async () => {
  await newPage("Guide a");
  await newPage("Guide b");
  await newPage("Guide c");

  const offset = await searchPagesByTitle("guide", undefined, { page: 2, perPage: 2 });
  const keyset = await searchPagesByTitle("guide", undefined, { perPage: 2, after: undefined });

  expect(offset.total).toBe(3);
  expect(offset.entries).toHaveLength(1);
  expect(keyset.hasMore).toBe(true);
  expect(keyset.entries).toHaveLength(2);
});
