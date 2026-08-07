import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import type { PageEntry } from "NextPress/db/queries/pages";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// The page with the slug "locked" fails every guard.
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserDeletePage: async (page: PageEntry) => page.slug !== "locked",
  canCurrentUserPurgePage: async (page: PageEntry) => page.slug !== "locked",
  canCurrentUserEditPage: async (page: PageEntry) => page.slug !== "locked" && { canPublish: true },
}));

const { purgePages, restorePages, trashPages } = await import("../../app/cpanel/(panel)/pages/deleteActions");
const { findPageById } = await import("NextPress/db/queries/pages");
const { pages } = await import("NextPress/db/schema/pages");

const AUTHOR = "author";

async function insertPage(slug: string, status: "draft" | "published" | "trash"): Promise<number> {
  const [page] = await testDb
    .insert(pages)
    .values({ slug, title: slug, authorId: AUTHOR, pageType: "page", status })
    .returning({ id: pages.id });
  return page.id;
}

async function statusOf(id: number) {
  return (await findPageById(id))?.status;
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("trashPages trashes every page", async () => {
  const about = await insertPage("about", "published");
  const team = await insertPage("team", "draft");

  expect(await trashPages([about, team])).toEqual({ ok: true });
  expect(await statusOf(about)).toBe("trash");
  expect(await statusOf(team)).toBe("trash");
});

test("trashPages changes no page when one page fails its guard", async () => {
  const about = await insertPage("about", "published");
  const locked = await insertPage("locked", "published");

  expect(await trashPages([about, locked])).toEqual({
    ok: false,
    error: '"locked": You cannot delete that page. No page was changed.',
  });
  expect(await statusOf(about)).toBe("published");
  expect(await statusOf(locked)).toBe("published");
});

test("trashPages changes no page when one page no longer exists", async () => {
  const about = await insertPage("about", "published");

  expect(await trashPages([about, about + 1000])).toEqual({
    ok: false,
    error: "That page no longer exists. No page was changed.",
  });
  expect(await statusOf(about)).toBe("published");
});

test("purgePages deletes every page", async () => {
  const old = await insertPage("old", "trash");
  const older = await insertPage("older", "trash");

  expect(await purgePages([old, older])).toEqual({ ok: true });
  expect(await findPageById(old)).toBeUndefined();
  expect(await findPageById(older)).toBeUndefined();
});

test("purgePages deletes no page when one page fails its guard", async () => {
  const old = await insertPage("old", "trash");
  const locked = await insertPage("locked", "trash");

  expect(await purgePages([old, locked])).toEqual({
    ok: false,
    error: '"locked": You cannot delete that page. No page was changed.',
  });
  expect(await statusOf(old)).toBe("trash");
});

test("purgePages deletes no page when one page no longer exists", async () => {
  const old = await insertPage("old", "trash");

  expect(await purgePages([old, old + 1000])).toEqual({
    ok: false,
    error: "That page no longer exists. No page was changed.",
  });
  expect(await statusOf(old)).toBe("trash");
});

test("restorePages restores no page when one page fails its guard", async () => {
  const old = await insertPage("old", "trash");
  const locked = await insertPage("locked", "trash");

  expect(await restorePages([old, locked])).toEqual({
    ok: false,
    error: '"locked": You cannot delete that page. No page was changed.',
  });
  expect(await statusOf(old)).toBe("trash");
});
