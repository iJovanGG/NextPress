import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { NO_INDEX_OPTION } from "NextPress/page-types/commonPageOptions";
import type { PageMeta } from "NextPress/registries/types/pageTypes";

// Which URLs the sitemap lists is the query's whole behaviour, so these tests
// seed pages and routes and read the entries back.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { addRoute } = await import("NextPress/db/queries/routes");
const { listSitemapEntries } = await import("NextPress/db/queries/sitemap");
const { pages } = await import("NextPress/db/schema/pages");
const { routes } = await import("NextPress/db/schema/routes");

const ACTIVE = ["pageType:page", "pageType:post"];

beforeEach(async () => {
  await truncateAll();
  await seedUser("author");
});
afterAll(closeTestDb);

async function seedPage(
  slug: string,
  values: {
    status?: "published" | "draft" | "trash";
    pageType?: string;
    meta?: PageMeta;
    specialType?: string;
    deletedAt?: Date;
    updatedAt?: Date;
  } = {}
): Promise<number> {
  const [page] = await testDb
    .insert(pages)
    .values({ slug, title: slug, status: "published", authorId: "author", ...values })
    .returning({ id: pages.id });
  return page.id;
}

async function entries(noIndexSpecialTypes: string[] = [], activeTargetTypes = ACTIVE) {
  return listSitemapEntries({ activeTargetTypes, noIndexSpecialTypes });
}

async function listed(noIndexSpecialTypes: string[] = [], activeTargetTypes = ACTIVE) {
  return (await entries(noIndexSpecialTypes, activeTargetTypes)).map((entry) => entry.path);
}

describe("the sitemap", () => {
  test("lists a published page", async () => {
    await addRoute(null, "about", "pageType:page", await seedPage("about"));

    expect(await listed()).toEqual(["about"]);
  });

  test("leaves out a draft and a trashed page", async () => {
    await addRoute(null, "draft", "pageType:page", await seedPage("draft", { status: "draft" }));
    await addRoute(null, "gone", "pageType:page", await seedPage("gone", { status: "trash" }));
    await addRoute(
      null,
      "deleted",
      "pageType:page",
      await seedPage("deleted", { deletedAt: new Date() })
    );

    expect(await listed()).toEqual([]);
  });

  test("leaves out a page with Hide from search engines", async () => {
    await addRoute(null, "hidden", "pageType:page", await seedPage("hidden", { meta: { [NO_INDEX_OPTION]: true } }));
    await addRoute(null, "shown", "pageType:page", await seedPage("shown", { meta: { [NO_INDEX_OPTION]: false } }));

    expect(await listed()).toEqual(["shown"]);
  });

  test("leaves out a page that holds a noindex special type", async () => {
    await addRoute(null, "login", "pageType:page", await seedPage("login", { specialType: "login" }));
    await addRoute(null, "about", "pageType:page", await seedPage("about"));

    expect(await listed(["login"])).toEqual(["about"]);
    expect(await listed([])).toEqual(["about", "login"]);
  });

  test("leaves out a page of an inactive target type", async () => {
    await addRoute(null, "about", "pageType:page", await seedPage("about"));
    await addRoute(null, "item", "pageType:product", await seedPage("item", { pageType: "product" }));

    expect(await listed()).toEqual(["about"]);
  });

  test("leaves out a type root, which holds no page", async () => {
    await addRoute(null, "post", "pageTypeRoot:post", null);

    expect(await listed()).toEqual([]);
  });

  test("lists a fallback row at its own URL while the canonical target type is inactive", async () => {
    const id = await seedPage("hello", { pageType: "post" });
    await addRoute(null, "news-hello", "pageTax:post:category", id);
    const fallback = await addRoute(null, "post-hello", "fallbackPageTax:post:category", id);
    await testDb.update(routes).set({ routeType: "fallback" }).where(eq(routes.id, fallback));

    expect(await listed([], ["fallbackPageTax:post:category"])).toEqual([
      "post-hello",
    ]);
    expect(await listed([], ["pageTax:post:category"])).toEqual([
      "news-hello",
    ]);
  });

  test("lists one entry for two rows with the same URL, the core page by the ranking", async () => {
    const core = await seedPage("shared");
    await addRoute(null, "shared", "pageType:page", core);
    await addRoute(null, "shared", "pageType:post", await seedPage("shared", { pageType: "post" }));

    expect((await entries()).map((entry) => entry.path)).toEqual(["shared"]);
  });

  test("does not hand a URL to the lower row when the winner is noindex", async () => {
    await addRoute(null, "shared", "pageType:page", await seedPage("shared", { meta: { [NO_INDEX_OPTION]: true } }));
    await addRoute(null, "shared", "pageType:post", await seedPage("shared", { pageType: "post" }));

    expect(await listed()).toEqual([]);
  });

  test("falls to the lower row when the winner is a draft, as the site does", async () => {
    await addRoute(null, "shared", "pageType:page", await seedPage("shared", { status: "draft" }));
    await addRoute(null, "shared", "pageType:post", await seedPage("shared", { pageType: "post" }));

    expect(await listed()).toEqual(["shared"]);
  });

  test("lists the home page at the empty path", async () => {
    await addRoute(null, "", "pageType:page", await seedPage("home", { specialType: "home" }));

    expect(await listed()).toEqual([""]);
  });

  test("gives the page's updated_at as the last change time", async () => {
    const updatedAt = new Date("2026-03-04T05:06:07.000Z");
    await addRoute(null, "about", "pageType:page", await seedPage("about", { updatedAt }));

    expect(await entries()).toEqual([
      { path: "about", lastModified: updatedAt },
    ]);
  });
});
