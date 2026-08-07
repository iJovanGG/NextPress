import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createPage, updatePageById, findPageById } = await import("NextPress/db/queries/pages");

const AUTHOR = "author";

function newPage(slug: string, status?: "draft" | "published") {
  return createPage({ slug, content: [], authorId: AUTHOR, pageType: "page", status });
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("a page created as published has a publish date", async () => {
  const page = await newPage("a", "published");

  expect(page.publishedAt).toBeInstanceOf(Date);
});

test("a page that was never published has no publish date", async () => {
  const page = await newPage("a");
  const saved = await updatePageById(page.id, { title: "New title" });

  expect(page.publishedAt).toBeNull();
  expect(saved?.publishedAt).toBeNull();
});

test("the first publish sets the publish date", async () => {
  const page = await newPage("a");
  const saved = await updatePageById(page.id, { status: "published" });

  expect(saved?.publishedAt).toBeInstanceOf(Date);
});

test("unpublish and republish keep the first publish date", async () => {
  const page = await newPage("a", "published");
  const first = page.publishedAt;

  await updatePageById(page.id, { status: "draft" });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const republished = await updatePageById(page.id, { status: "published" });

  expect(republished?.publishedAt).toEqual(first);
});

test("trash and restore keep the publish date", async () => {
  const page = await newPage("a", "published");

  await updatePageById(page.id, { status: "trash", deletedAt: new Date() });
  await updatePageById(page.id, { status: "draft", deletedAt: null });
  const found = await findPageById(page.id);

  expect(found?.publishedAt).toEqual(page.publishedAt);
});

