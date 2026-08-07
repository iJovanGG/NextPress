import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

// The visibility matrix is three overlapping conditions, and which rows survive
// them is the whole question. Note the leftJoin's orphan-author case is
// unreachable: pages.author_id restricts, so no page can outlive its author.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { isPageListed, listPagesPaged } = await import("NextPress/db/queries/pages");
const { pages } = await import("NextPress/db/schema/pages");

const VIEWER = "viewer";
const OTHER = "other";

type Status = "draft" | "published" | "trash";

interface Seed {
  slug: string;
  title?: string;
  status?: Status;
  authorId?: string;
  pageType?: string;
  updatedAt?: Date;
}

async function seedPages(rows: Seed[]): Promise<void> {
  await testDb.insert(pages).values(
    rows.map((row, index) => ({
      slug: row.slug,
      title: row.title ?? row.slug,
      status: row.status ?? ("published" as const),
      authorId: row.authorId ?? VIEWER,
      pageType: row.pageType ?? "page",
      updatedAt: row.updatedAt ?? new Date(2026, 0, 1 + index),
    }))
  );
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(VIEWER);
  await seedUser(OTHER);
});

afterAll(closeTestDb);

test("trash is a destination, not a state to browse past -- it is absent unless asked for by name", async () => {
  await seedPages([
    { slug: "live" },
    { slug: "binned", status: "trash" },
  ]);

  const { entries, total } = await listPagesPaged();
  expect(entries.map((entry) => entry.slug)).toEqual(["live"]);
  expect(total).toBe(1);
});

test("asking for trash by name lists only trashed pages", async () => {
  await seedPages([
    { slug: "live" },
    { slug: "binned", status: "trash" },
  ]);

  const { entries } = await listPagesPaged({ status: "trash" });
  expect(entries.map((entry) => entry.slug)).toEqual(["binned"]);
});

test("a scope without an author lists everyone's pages, drafts too", async () => {
  await seedPages([
    { slug: "mine", status: "draft", authorId: VIEWER },
    { slug: "theirs-draft", status: "draft", authorId: OTHER },
    { slug: "theirs", authorId: OTHER },
  ]);

  const { entries } = await listPagesPaged({ scopes: [{ pageType: "page", visibility: {} }] });

  expect(entries.map((entry) => entry.slug).sort()).toEqual(["mine", "theirs", "theirs-draft"]);
});

test("scoping to an author hides others' pages", async () => {
  await seedPages([
    { slug: "mine-public", authorId: VIEWER },
    { slug: "mine-draft", status: "draft", authorId: VIEWER },
    { slug: "theirs", authorId: OTHER },
  ]);

  const { entries } = await listPagesPaged({
    scopes: [{ pageType: "page", visibility: { authorId: VIEWER } }],
  });

  expect(entries.map((entry) => entry.slug).sort()).toEqual(["mine-draft", "mine-public"]);
});

test("the author is resolved through the join rather than stored on the row", async () => {
  await seedPages([{ slug: "about" }]);

  const { entries } = await listPagesPaged();
  expect(entries[0]).toMatchObject({
    authorName: VIEWER,
    authorEmail: `${VIEWER}@test.local`,
  });
});

test("the search matches the title only, and an underscore in it is a literal", async () => {
  await seedPages([
    { slug: "a_b", title: "Nothing" },
    { slug: "axb", title: "Nothing" },
    { slug: "other", title: "a_b" },
    { slug: "third", title: "axb" },
  ]);

  const { entries } = await listPagesPaged({ search: "a_b" });
  expect(entries.map((entry) => entry.slug)).toEqual(["other"]);
});

test("a search under 3 characters is ignored, and spaces do not count", async () => {
  await seedPages([{ slug: "one", title: "Alpha" }, { slug: "two", title: "Beta" }]);

  expect((await listPagesPaged({ search: "al" })).total).toBe(2);
  expect((await listPagesPaged({ search: "  al  " })).total).toBe(2);
  expect((await listPagesPaged({ search: " alp " })).total).toBe(1);
});

test("status, pageType and search narrow together rather than replacing each other", async () => {
  await seedPages([
    { slug: "hit", status: "draft", pageType: "post", title: "Target" },
    { slug: "wrong-status", status: "published", pageType: "post", title: "Target" },
    { slug: "wrong-type", status: "draft", pageType: "page", title: "Target" },
    { slug: "wrong-search", status: "draft", pageType: "post", title: "Nope" },
  ]);

  const { entries, total } = await listPagesPaged({
    status: "draft",
    scopes: [{ pageType: "post" }],
    search: "Target",
  });

  expect(entries.map((entry) => entry.slug)).toEqual(["hit"]);
  expect(total).toBe(1);
});

test("the list is ordered by updatedAt, newest first unless asked for oldest first", async () => {
  await seedPages([
    { slug: "older", updatedAt: new Date(2026, 0, 1) },
    { slug: "newer", updatedAt: new Date(2026, 0, 9) },
  ]);

  expect((await listPagesPaged()).entries.map((entry) => entry.slug)).toEqual(["newer", "older"]);
  expect((await listPagesPaged({ sortDirection: "asc" })).entries.map((entry) => entry.slug)).toEqual(["older", "newer"]);
});

test("total counts matches across pages, not just the page returned", async () => {
  await seedPages(
    Array.from({ length: 25 }, (_, index) => ({ slug: `page-${index}` }))
  );

  const first = await listPagesPaged({ perPage: 20 });
  expect(first.entries).toHaveLength(20);
  expect(first.total).toBe(25);

  const second = await listPagesPaged({ page: 2, perPage: 20 });
  expect(second.entries).toHaveLength(5);
  expect(second.total).toBe(25);
});

test("page zero and a negative perPage clamp rather than producing a negative offset", async () => {
  await seedPages([{ slug: "one" }, { slug: "two" }]);

  expect((await listPagesPaged({ page: 0 })).entries).toHaveLength(2);
  expect((await listPagesPaged({ perPage: -5 })).entries).toHaveLength(1);
});

test("scopes list only the pages of those types, and leave out trash", async () => {
  await seedPages([
    { slug: "a-live", pageType: "a" },
    { slug: "b-live", pageType: "b" },
    { slug: "c-live", pageType: "c" },
    { slug: "a-binned", pageType: "a", status: "trash" },
  ]);

  const { entries, total } = await listPagesPaged({
    scopes: [{ pageType: "a" }, { pageType: "b" }],
    sortDirection: "asc",
  });

  expect(entries.map((entry) => entry.slug)).toEqual(["a-live", "b-live"]);
  expect(total).toBe(2);
});

test("each scope applies its own visibility", async () => {
  await seedPages([
    { slug: "a-mine", pageType: "a", authorId: VIEWER },
    { slug: "a-theirs", pageType: "a", authorId: OTHER },
    { slug: "b-mine", pageType: "b", authorId: VIEWER },
    { slug: "b-theirs", pageType: "b", authorId: OTHER },
  ]);

  const { entries } = await listPagesPaged({
    scopes: [
      { pageType: "a", visibility: { authorId: VIEWER } },
      { pageType: "b", visibility: {} },
    ],
    sortDirection: "asc",
  });

  expect(entries.map((entry) => entry.slug)).toEqual(["a-mine", "b-mine", "b-theirs"]);
});

test("scopes and search narrow together", async () => {
  await seedPages([
    { slug: "a-news", pageType: "a", title: "News" },
    { slug: "a-about", pageType: "a", title: "About" },
    { slug: "b-news", pageType: "b", title: "News" },
    { slug: "c-news", pageType: "c", title: "News" },
  ]);

  const { entries } = await listPagesPaged({
    scopes: [{ pageType: "a" }, { pageType: "b" }],
    search: "news",
    sortDirection: "asc",
  });

  expect(entries.map((entry) => entry.slug)).toEqual(["a-news", "b-news"]);
});

test("an empty list of scopes lists no page at all", async () => {
  await seedPages([{ slug: "live" }]);

  expect(await listPagesPaged({ scopes: [] })).toEqual({ entries: [], total: 0 });
});

test("an entry carries its canonical route's url, or null without one", async () => {
  const { routes } = await import("NextPress/db/schema/routes");
  await seedPages([
    { slug: "local-post", pageType: "post" },
    { slug: "unrouted", status: "draft" },
  ]);
  const ids = Object.fromEntries(
    (await testDb.select({ id: pages.id, slug: pages.slug }).from(pages)).map((row) => [row.slug, row.id])
  );

  const [root] = await testDb
    .insert(routes)
    .values({ refId: null, slug: "category", targetType: "taxonomyRoot:category", targetId: null, label: null })
    .returning({ id: routes.id });
  // A term with the page's id, so only the page's own target type may match.
  const [term] = await testDb
    .insert(routes)
    .values({ refId: root.id, slug: "news", targetType: "taxonomy:category", targetId: ids["local-post"], label: null })
    .returning({ id: routes.id });
  await testDb.insert(routes).values({
    refId: term.id,
    slug: "local-post",
    targetType: "pageTax:post:category",
    targetId: ids["local-post"],
    label: null,
  });

  const { entries } = await listPagesPaged({ status: undefined });
  const urlOf = (slug: string) => entries.find((entry) => entry.slug === slug)?.urlPath;

  expect(urlOf("local-post")).toBe("category/news/local-post");
  expect(urlOf("unrouted")).toBeNull();
});

test("a single page is listed under the same rules as the list", async () => {
  await seedPages([
    { slug: "mine", authorId: VIEWER },
    { slug: "theirs", authorId: OTHER },
    { slug: "binned", status: "trash" },
  ]);
  const ids = Object.fromEntries(
    (await testDb.select({ id: pages.id, slug: pages.slug }).from(pages)).map((row) => [row.slug, row.id])
  );

  expect(await isPageListed(ids["mine"], { authorId: VIEWER })).toBe(true);
  expect(await isPageListed(ids["theirs"], {})).toBe(true);
  expect(await isPageListed(ids["theirs"], { authorId: VIEWER })).toBe(false);
  expect(await isPageListed(ids["binned"], {})).toBe(false);
  expect(await isPageListed(9999, {})).toBe(false);
});
