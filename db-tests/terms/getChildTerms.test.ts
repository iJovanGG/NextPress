import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { TermTreeCursor } from "NextPress/db/queries/termLookup";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { getChildTerms } = await import("NextPress/db/queries/termLookup");
const { terms } = await import("NextPress/db/schema/terms");
const { ServerException } = await import("NextPress/server-actions/ServerException");

const capabilities = { manage: "m", edit: "m", delete: "m", assign: "m" };

nextpressRegistries.taxonomies.register(
  testAddon("tax", {
    taxonomies: [{ name: "category", slug: "category", pageTypes: ["page"], capabilities }],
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

let root: number;

beforeEach(async () => {
  await truncateAll();
  root = await newTerm("category", "root");
});

afterAll(closeTestDb);

test("only the direct children come back, in tree order", async () => {
  const first = await newTerm("category", "first", root);
  await newTerm("category", "second", root);
  await newTerm("category", "grandchild", first);
  await newTerm("category", "other-root");

  const result = await getChildTerms(root);

  expect(slugs(result)).toEqual(["first", "second"]);
  expect(result.total).toBe(2);
});

test("an entry holds the seven term fields", async () => {
  const child = await newTerm("category", "first", root);

  const [entry] = (await getChildTerms(root)).entries;

  expect(entry).toEqual({
    id: child,
    taxonomy: "category",
    parentId: root,
    title: "first",
    slug: "first",
    termOptions: {},
    urlPath: null,
  });
});

test("a leaf, a missing term and a term of an undeclared taxonomy give nothing", async () => {
  const ghost = await newTerm("ghost", "ghost");
  await newTerm("ghost", "ghost-child", ghost);

  expect(await getChildTerms(root)).toEqual({ entries: [], total: 0 });
  expect(await getChildTerms(9999)).toEqual({ entries: [], total: 0 });
  expect(await getChildTerms(ghost)).toEqual({ entries: [], total: 0 });
  expect(await getChildTerms(ghost, { after: undefined })).toEqual({ entries: [], hasMore: false });
});

test("the offset form follows page and perPage", async () => {
  for (const slug of ["a", "b", "c"]) await newTerm("category", slug, root);

  const second = await getChildTerms(root, { page: 2, perPage: 2 });

  expect(slugs(second)).toEqual(["c"]);
  expect(second.total).toBe(3);
});

test("nextCursor walks every child once and is absent on the last page", async () => {
  for (const slug of ["a", "b", "c", "d", "e"]) await newTerm("category", slug, root);

  const seen: string[] = [];
  let after: TermTreeCursor | undefined;
  let hasMore = true;
  let last;
  while (hasMore) {
    last = await getChildTerms(root, { perPage: 2, after });
    seen.push(...slugs(last));
    after = last.nextCursor;
    hasMore = last.hasMore;
  }

  expect(seen).toEqual(["a", "b", "c", "d", "e"]);
  expect(last?.nextCursor).toBeUndefined();
  expect("total" in last!).toBe(false);
});

test("a cursor of the wrong shape throws", async () => {
  await newTerm("category", "a", root);

  await expect(
    getChildTerms(root, { after: { sortOrder: "1", id: 1 } as unknown as TermTreeCursor })
  ).rejects.toThrow(ServerException);
});
