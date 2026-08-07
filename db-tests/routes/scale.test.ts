import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, rawTestSql, seedUser, testDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Timings, not correctness: one type root with 10k pages, then a root rename,
// a page trash/purge and a root delete. Logged rather than asserted,
// since a threshold would fail on a slower machine. The pages are bulk
// inserted: 100k savePage calls would take minutes and time nothing routing does.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: AUTHOR }),
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserCreatePageOfType: async () => ({ canPublish: true }),
  canCurrentUserEditPage: async () => ({ canPublish: true }),
  canCurrentUserPurgePage: async () => true,
  canCurrentUserDeletePage: async () => true,
  canCurrentUserUseBuilder: async () => true,
}));

const AUTHOR = "author";
const TYPE = "bulkPost";
const PAGE_COUNT = 10_000;

const { purgePages, trashPages } = await import("../../app/cpanel/(panel)/pages/deleteActions");
const { addPageTypeRoute, deleteRoute, findPageTypeRootId, lookupRoute, saveTargetRoute } = await import(
  "NextPress/db/queries/routes"
);
const { routes } = await import("NextPress/db/schema/routes");

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);

  nextpressRegistries.pageTypes.register(testAddon("core", {
    pageTypes: [{ name: "page" }],
    pageOptionGroups: [],
    pageOptions: [],
  }));
  nextpressRegistries.pageTypes.register(testAddon("bulk", {
      pageTypes: [{ name: TYPE, slug: TYPE }],
      pageOptionGroups: [],
      pageOptions: [],
    }));
});

afterAll(async () => {
  nextpressRegistries.pageTypes.unregisterAddon("plugin:core");
  nextpressRegistries.pageTypes.unregisterAddon("plugin:bulk");
  await closeTestDb();
});

async function time<T>(label: string, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const result = await run();
  console.log(`[scale] ${label}: ${(performance.now() - start).toFixed(1)}ms`);
  return result;
}

// One root with PAGE_COUNT published pages under it, bulk inserted.
async function buildTree(): Promise<number[]> {
  await addPageTypeRoute(TYPE, TYPE, null);

  const pageIds = await time(`build 1 root x ${PAGE_COUNT} pages`, async () => {
    const rows = await rawTestSql<{ id: number }[]>`
      insert into pages (slug, title, status, page_type, author_id)
      select 'page-' || i, 'Page ' || i, 'published', ${TYPE}, ${AUTHOR}
      from generate_series(1, ${PAGE_COUNT}) as i
      returning id
    `;
    await rawTestSql`
      insert into routes (ref_id, slug, target_type, target_id, label)
      select root.id, p.slug, ${`pageType:${TYPE}`}, p.id, p.title
      from pages p, routes root
      where root.target_type = ${`pageTypeRoot:${TYPE}`} and root.route_type = 'canonical'
    `;
    return rows.map((row) => row.id);
  });

  const [{ count }] = await rawTestSql<{ count: number }[]>`
    select count(*)::int as count from routes
  `;
  expect(count).toBe(1 + PAGE_COUNT);

  return pageIds;
}

async function canonicalCount(urlPrefix: string): Promise<number> {
  const [{ count }] = await rawTestSql<{ count: number }[]>`
    select count(*)::int as count from routes
    where route_type = 'canonical' and url_path like ${urlPrefix}
  `;
  return count;
}

test(
  "one type root x 10k pages: build, rename the root, trash and purge a page, delete the root",
  { timeout: 300_000 },
  async () => {
    const pageIds = await buildTree();

    await time(`rename the root's slug (${PAGE_COUNT} children follow)`, () =>
      addPageTypeRoute(`${TYPE}-renamed`, TYPE, null)
    );

    expect(await canonicalCount(`${TYPE}-renamed/%`)).toBe(PAGE_COUNT);

    const [samplePageId] = pageIds;
    await time("trash one page", () => trashPages([samplePageId]));
    await time("purge that same page", () => purgePages([samplePageId]));

    // A root is not a page, so it is deleted through the query, not purgePages.
    const root = await findPageTypeRootId(TYPE);
    await time(`delete the root with redirects (${PAGE_COUNT - 1} children move to the site root)`, () =>
      deleteRoute(root, null, true)
    );

    const rootRows = await testDb
      .select()
      .from(routes)
      .where(eq(routes.targetType, `pageTypeRoot:${TYPE}`));
    expect(rootRows).toEqual([]);
    expect(await lookupRoute([`${TYPE}-renamed`, "page-2"])).toMatchObject([
      { routeType: "redirect", redirectPath: "page-2" },
    ]);
  }
);

test(
  "one type root x 10k pages: rename the root without leaving redirects",
  { timeout: 300_000 },
  async () => {
    await buildTree();

    await time(`rename the root's slug without redirects (${PAGE_COUNT} children follow)`, () =>
      saveTargetRoute(null, `${TYPE}-renamed`, `pageTypeRoot:${TYPE}`, null, null, false)
    );

    expect(await canonicalCount(`${TYPE}-renamed/%`)).toBe(PAGE_COUNT);
    const redirects = await testDb.select().from(routes).where(eq(routes.routeType, "redirect"));
    expect(redirects).toEqual([]);

    const root = await findPageTypeRootId(TYPE);
    await time(`delete the root without redirects (${PAGE_COUNT} children move to the site root)`, () =>
      deleteRoute(root, null, false)
    );
    expect(await canonicalCount("page-%")).toBe(PAGE_COUNT);
  }
);

test(
  "one type root x 10k pages: renaming it repeatedly costs the same each time",
  { timeout: 300_000 },
  async () => {
    await buildTree();

    for (let i = 1; i <= 5; i++) {
      const slug = `${TYPE}-v${i}`;
      await time(`rename #${i} with redirects`, () =>
        saveTargetRoute(null, slug, `pageTypeRoot:${TYPE}`, null, null, true)
      );

      // Every older redirect lands on the newest url through its row.
      const [{ redirects, stale }] = await rawTestSql<{ redirects: number; stale: number }[]>`
        select count(*)::int as redirects,
          count(*) filter (where c.url_path not like ${`${slug}%`})::int as stale
        from routes r join routes c on c.id = r.ref_id
        where r.route_type = 'redirect'
      `;
      console.log(`[scale]   redirect rows after #${i}: ${redirects}`);
      expect(redirects).toBe(i * (PAGE_COUNT + 1));
      expect(stale).toBe(0);
    }
  }
);
