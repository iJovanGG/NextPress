import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { TermTreeCursor } from "NextPress/db/queries/termLookup";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { getTaxonomyTerms } = await import("NextPress/db/queries/termLookup");
const { terms } = await import("NextPress/db/schema/terms");
const { ServerException } = await import("NextPress/server-actions/ServerException");

const capabilities = { manage: "m", edit: "m", delete: "m", assign: "m" };

nextpressRegistries.taxonomies.register(
  testAddon("tax", {
    taxonomies: [
      { name: "category", slug: "category", pageTypes: ["page"], capabilities },
      { name: "tag", slug: "tag", pageTypes: ["page"], capabilities },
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

function slugs(result: { entries: { slug: string }[] }): string[] {
  return result.entries.map((entry) => entry.slug);
}

beforeEach(truncateAll);
afterAll(closeTestDb);

test("terms of every level come in tree order, a parent before its children", async () => {
  const first = await newTerm("category", "first");
  const second = await newTerm("category", "second");
  await newTerm("category", "first-child", first);
  await newTerm("category", "second-child", second);
  await newTerm("tag", "other-taxonomy");

  const result = await getTaxonomyTerms("category");

  expect(slugs(result)).toEqual(["first", "first-child", "second", "second-child"]);
  expect(result.total).toBe(4);
});

test("an unregistered taxonomy gives nothing", async () => {
  await newTerm("ghost", "ghost");

  expect(await getTaxonomyTerms("ghost")).toEqual({ entries: [], total: 0 });
  expect(await getTaxonomyTerms("ghost", { after: undefined })).toEqual({ entries: [], hasMore: false });
});

test("the offset form follows page and perPage", async () => {
  for (const slug of ["a", "b", "c"]) await newTerm("category", slug);

  const second = await getTaxonomyTerms("category", { page: 2, perPage: 2 });

  expect(slugs(second)).toEqual(["c"]);
  expect(second.total).toBe(3);
});

test("nextCursor walks every term once and is absent on the last page", async () => {
  const a = await newTerm("category", "a");
  await newTerm("category", "a-child", a);
  for (const slug of ["b", "c", "d"]) await newTerm("category", slug);

  const seen: string[] = [];
  let after: TermTreeCursor | undefined;
  let hasMore = true;
  let last;
  while (hasMore) {
    last = await getTaxonomyTerms("category", { perPage: 2, after });
    seen.push(...slugs(last));
    after = last.nextCursor;
    hasMore = last.hasMore;
  }

  expect(seen).toEqual(["a", "a-child", "b", "c", "d"]);
  expect(last?.nextCursor).toBeUndefined();
});

test("a cursor of the wrong shape throws", async () => {
  await newTerm("category", "a");

  await expect(
    getTaxonomyTerms("category", { after: { sortOrder: "1", id: 1 } as unknown as TermTreeCursor })
  ).rejects.toThrow(ServerException);
});
