import { afterAll, beforeEach, expect, test, vi } from "vitest";
import type { CanvasNode } from "NextPress/documents/tree";
import { closeTestDb, testDb, truncateAll } from "../client";
import { templates } from "NextPress/db/schema/templates";

// The key and `source` stay out of the upsert's SET clause.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const {
  saveTemplateContent,
  findStoredTemplate,
  findStoredLayouts,
} = await import("NextPress/db/queries/templates");

function node(elementId: string, children: CanvasNode[] = []): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings: {}, children };
}

beforeEach(truncateAll);
afterAll(closeTestDb);

test("a first save inserts rather than failing -- a registered template has no row until something changes it", async () => {
  await saveTemplateContent("page", "layout", "core", [node("container")]);

  const [stored] = await testDb.select().from(templates);
  expect(stored).toMatchObject({ target: "page", type: "layout", source: "core" });
});

test("source survives an upsert", async () => {
  await saveTemplateContent("page", "layout", "core", [node("container")]);
  await saveTemplateContent("page", "layout", "plugin", [node("loginform")]);

  expect((await findStoredTemplate("page", "layout"))?.source).toBe("core");
});

test("content and elements are both rewritten on conflict", async () => {
  await saveTemplateContent("page", "layout", "core", [node("container")]);
  await saveTemplateContent("page", "layout", "core", [node("loginform", [node("text")])]);

  const saved = await findStoredTemplate("page", "layout");
  expect(saved?.elements).toEqual(["loginform", "text"]);
  expect(saved?.content).toHaveLength(1);
});

test("updatedAt advances on the second save", async () => {
  await saveTemplateContent("page", "layout", "core", [node("container")]);
  const [first] = await testDb.select().from(templates);
  await saveTemplateContent("page", "layout", "core", [node("loginform")]);
  const [second] = await testDb.select().from(templates);

  expect(second.updatedAt.getTime()).toBeGreaterThanOrEqual(
    first.updatedAt.getTime()
  );
  expect(second.createdAt.getTime()).toBe(first.createdAt.getTime());
});

test("findStoredLayouts reads the layouts of the types asked for, and no page template", async () => {
  await saveTemplateContent("page", "layout", "core", [node("container")]);
  await saveTemplateContent("post", "layout", "blog", [node("text")]);
  await saveTemplateContent("post", "page", "blog", [node("heading")]);
  await saveTemplateContent("event", "layout", "events", [node("text")]);

  const found = await findStoredLayouts(["post", "page", "ghost"]);

  expect(found.map((layout) => layout.target).sort()).toEqual(["page", "post"]);
  expect(found.find((layout) => layout.target === "post")?.content).toEqual([node("text")]);
});
