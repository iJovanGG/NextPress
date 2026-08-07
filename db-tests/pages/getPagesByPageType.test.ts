import { afterAll, beforeEach, expect, test, vi } from "vitest";
import type { PageCursor } from "NextPress/db/queries/pageLookup";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { createPage } = await import("NextPress/db/queries/pages");
const { addRoute } = await import("NextPress/db/queries/routes");
const { getPagesByPageType } = await import("NextPress/db/queries/pageLookup");
const { ServerException } = await import("NextPress/server-actions/ServerException");
const { pages } = await import("NextPress/db/schema/pages");
const { eq } = await import("drizzle-orm");

const AUTHOR = "author";

registerCorePageTypes();
nextpressRegistries.pageTypes.register(testAddon("blog", { pageTypes: [{ name: "post", slug: "post" }] }));

async function newPage(slug: string, options: { status?: "draft" | "published" | "trash"; pageType?: string; at?: string } = {}) {
  const created = await createPage({
    slug,
    title: slug,
    content: [],
    authorId: AUTHOR,
    pageType: options.pageType ?? "page",
    status: options.status ?? "published",
  });
  if (options.at) {
    await testDb.update(pages).set({ publishedAt: new Date(options.at) }).where(eq(pages.id, created.id));
  }
  return created;
}

function slugs(result: { entries: { slug: string }[] }): string[] {
  return result.entries.map((entry) => entry.slug);
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("only published pages come back", async () => {
  await newPage("live");
  await newPage("d", { status: "draft" });
  await newPage("t", { status: "trash" });

  expect(slugs(await getPagesByPageType("page"))).toEqual(["live"]);
});

test("one type, several types, an undeclared type and an empty array", async () => {
  await newPage("a", { at: "2026-01-01" });
  await newPage("b", { pageType: "post", at: "2026-01-02" });
  await newPage("c", { pageType: "gone", at: "2026-01-03" });

  expect(slugs(await getPagesByPageType("post"))).toEqual(["b"]);
  expect(slugs(await getPagesByPageType(["page", "post"]))).toEqual(["b", "a"]);
  expect(slugs(await getPagesByPageType(["page", "gone"]))).toEqual(["a"]);
  expect(await getPagesByPageType([])).toEqual({ entries: [], total: 0 });
  expect(await getPagesByPageType("gone")).toEqual({ entries: [], total: 0 });
});

test("the newest page comes first and a tie goes by the higher id", async () => {
  await newPage("old", { at: "2026-01-01" });
  await newPage("tie-1", { at: "2026-02-01" });
  await newPage("tie-2", { at: "2026-02-01" });
  await newPage("new", { at: "2026-03-01" });

  expect(slugs(await getPagesByPageType("page"))).toEqual(["new", "tie-2", "tie-1", "old"]);
});

test("pages and total, with perPage and page clamps", async () => {
  for (let index = 1; index <= 5; index++) {
    await newPage(`p${index}`, { at: `2026-01-0${index}` });
  }

  const second = await getPagesByPageType("page", { page: 2, perPage: 2 });
  expect(slugs(second)).toEqual(["p3", "p2"]);
  expect(second.total).toBe(5);

  expect(slugs(await getPagesByPageType("page", { page: 0, perPage: 0 }))).toEqual(["p5"]);
  expect((await getPagesByPageType("page")).entries).toHaveLength(5);
});

test("an entry holds the list fields and the page URL, without content", async () => {
  const created = await newPage("about");
  const routeId = await addRoute(null, "about", "pageType:page", created.id);
  await testDb.update(pages).set({ routeId }).where(eq(pages.id, created.id));

  const [entry] = (await getPagesByPageType("page")).entries;

  expect(entry).toEqual({
    id: created.id,
    slug: "about",
    title: "about",
    pageType: "page",
    meta: {},
    publishedAt: created.publishedAt,
    urlPath: "about",
  });
});

test("a page without a route_id has a null URL, also when a route exists", async () => {
  const lone = await newPage("lone");
  await addRoute(null, "lone", "pageType:page", lone.id);

  expect((await getPagesByPageType("page")).entries[0].urlPath).toBeNull();
});

test("keyset pages walk every page once, also across a tie", async () => {
  await newPage("p1", { at: "2026-01-01" });
  await newPage("p2", { at: "2026-02-01" });
  await newPage("p3", { at: "2026-02-01" });
  await newPage("p4", { at: "2026-02-01" });
  await newPage("p5", { at: "2026-03-01" });

  const seen: string[] = [];
  let after: PageCursor | undefined;
  let hasMore = true;
  while (hasMore) {
    const result = await getPagesByPageType("page", { perPage: 2, after });
    seen.push(...slugs(result));
    after = result.nextCursor;
    hasMore = result.hasMore;
  }

  expect(seen).toEqual(["p5", "p4", "p3", "p2", "p1"]);
});

test("nextCursor is present when there is more and absent on the last page", async () => {
  await newPage("a", { at: "2026-01-01" });
  await newPage("b", { at: "2026-01-02" });
  await newPage("c", { at: "2026-01-03" });

  const first = await getPagesByPageType("page", { perPage: 2, after: undefined });
  const last = await getPagesByPageType("page", { perPage: 2, after: first.nextCursor });

  expect(first.nextCursor).toBeDefined();
  expect(slugs(last)).toEqual(["a"]);
  expect(last.nextCursor).toBeUndefined();
});

test("a cursor of the term order shape throws", async () => {
  await expect(
    getPagesByPageType("page", { after: { sortOrder: "1", id: 1 } })
  ).rejects.toThrow(ServerException);
});

test("keyset without a cursor starts at the newest page and reports more", async () => {
  await newPage("a", { at: "2026-01-01" });
  await newPage("b", { at: "2026-01-02" });
  await newPage("c", { at: "2026-01-03" });

  const result = await getPagesByPageType("page", { perPage: 2, after: undefined });

  expect(slugs(result)).toEqual(["c", "b"]);
  expect(result.hasMore).toBe(true);
  expect("total" in result).toBe(false);
});

test("hasMore is false on the last page and a cursor past every page gives nothing", async () => {
  await newPage("a", { at: "2026-01-01" });
  await newPage("b", { at: "2026-01-02" });

  const exact = await getPagesByPageType("page", { perPage: 2, after: undefined });
  const past = await getPagesByPageType("page", { after: { publishedAt: new Date("2000-01-01"), id: 1 } });

  expect(exact.hasMore).toBe(false);
  expect(past).toEqual({ entries: [], hasMore: false });
});

test("a config with only perPage uses the offset form", async () => {
  await newPage("a");

  expect(await getPagesByPageType("page", { perPage: 5 })).toHaveProperty("total", 1);
});
