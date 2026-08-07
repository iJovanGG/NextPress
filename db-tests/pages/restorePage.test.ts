import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserDeletePage: async () => true,
  canCurrentUserPurgePage: async () => true,
}));

const { restorePages } = await import("../../app/cpanel/(panel)/pages/deleteActions");
const { findPageById } = await import("NextPress/db/queries/pages");
const { pages } = await import("NextPress/db/schema/pages");

const AUTHOR = "author";

async function insertPage(slug: string, status: "draft" | "trash"): Promise<number> {
  const [page] = await testDb
    .insert(pages)
    .values({ slug, title: slug, authorId: AUTHOR, pageType: "page", status })
    .returning({ id: pages.id });
  return page.id;
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("a restored page keeps its slug when it is free", async () => {
  const trashed = await insertPage("about", "trash");

  expect(await restorePages([trashed])).toEqual({ ok: true });
  expect(await findPageById(trashed)).toMatchObject({ slug: "about", status: "draft" });
});

test("a restored page gets a suffix when another page took its slug", async () => {
  const trashed = await insertPage("about", "trash");
  await insertPage("about", "draft");

  expect(await restorePages([trashed])).toEqual({ ok: true });
  expect(await findPageById(trashed)).toMatchObject({ slug: "about-2", status: "draft" });
});

test("two restored pages with the same slug get distinct slugs", async () => {
  const first = await insertPage("about", "trash");
  const second = await insertPage("about", "trash");

  expect(await restorePages([first, second])).toEqual({ ok: true });
  expect(await findPageById(first)).toMatchObject({ slug: "about", status: "draft" });
  expect(await findPageById(second)).toMatchObject({ slug: "about-2", status: "draft" });
});

test("restorePages restores no page when one page no longer exists", async () => {
  const trashed = await insertPage("about", "trash");

  expect(await restorePages([trashed, trashed + 1000])).toEqual({
    ok: false,
    error: "That page no longer exists. No page was changed.",
  });
  expect(await findPageById(trashed)).toMatchObject({ status: "trash" });
});
