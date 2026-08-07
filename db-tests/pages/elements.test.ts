import { afterAll, beforeEach, expect, test, vi } from "vitest";
import type { CanvasNode } from "NextPress/documents/tree";
import { closeTestDb, seedUser, truncateAll } from "../client";

// `elements` is denormalised from `content` in application code rather than by
// a generated column, so whether it re-derives on every write is a real
// question about the stored row.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createPage, updatePageById, findPageById } = await import(
  "NextPress/db/queries/pages"
);

const AUTHOR = "author";

function node(elementId: string, children: CanvasNode[] = []): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings: {}, children };
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("elements is derived on create from the content tree, nested children included", async () => {
  const page = await createPage({
    slug: "about",
    content: [node("container", [node("image", [node("text")])])],
    authorId: AUTHOR,
    pageType: "page",
  });

  expect(page.elements).toEqual(["container", "image", "text"]);
});

test("updating content re-derives elements rather than leaving the old set", async () => {
  const page = await createPage({
    slug: "about",
    content: [node("container")],
    authorId: AUTHOR,
    pageType: "page",
  });

  await updatePageById(page.id, { content: [node("loginform")] });

  expect((await findPageById(page.id))?.elements).toEqual(["loginform"]);
});

test("updating only the title leaves elements alone", async () => {
  const page = await createPage({
    slug: "about",
    content: [node("container")],
    authorId: AUTHOR,
    pageType: "page",
  });

  await updatePageById(page.id, { title: "Renamed" });

  const saved = await findPageById(page.id);
  expect(saved?.title).toBe("Renamed");
  expect(saved?.elements).toEqual(["container"]);
});

test("duplicate element ids collapse to one, and the list is sorted", async () => {
  const page = await createPage({
    slug: "about",
    content: [node("text"), node("container", [node("text")]), node("image")],
    authorId: AUTHOR,
    pageType: "page",
  });

  expect(page.elements).toEqual(["container", "image", "text"]);
});

test("a region map and a bare node list both derive the same way", async () => {
  const flat = await createPage({
    slug: "flat",
    content: [node("container"), node("text")],
    authorId: AUTHOR,
    pageType: "page",
  });

  const mapped = await createPage({
    slug: "mapped",
    content: { main: [node("container")], aside: [node("text")] },
    authorId: AUTHOR,
    pageType: "page",
  });

  expect(mapped.elements).toEqual(flat.elements);
});

test("an empty tree derives an empty list, not null", async () => {
  const page = await createPage({
    slug: "about",
    content: [],
    authorId: AUTHOR,
    pageType: "page",
  });

  expect(page.elements).toEqual([]);
});
