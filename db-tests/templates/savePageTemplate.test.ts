import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import type { CanvasNode } from "NextPress/documents/tree";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";

// A page template has no CSS file, so the bucket must stay untouched.
const storage = vi.hoisted(() => ({
  putObject: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {}),
  deleteObject: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {}),
}));
vi.mock("NextPress/media/storage", () => storage);
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: "admin", userRole: "admin" }),
}));

const guard = vi.hoisted(() => ({ allowed: true }));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageTemplates: async () => guard.allowed,
}));

const { savePageTemplate } = await import("NextPress/page-builder/templateActions");
const { findStoredTemplate } = await import("NextPress/db/queries/templates");
const { newPageStart } = await import("NextPress/templates/newPageStart");

const KEY = "core:container-0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";

function container(key: string): CanvasNode {
  return { key, elementId: "core:container", props: {}, settings: {}, children: [] };
}

function region(name: string, children: CanvasNode[]): CanvasNode {
  return { key: `${name}-key`, elementId: REGION_ELEMENT_ID, props: {}, settings: { name }, children };
}

beforeEach(async () => {
  await truncateAll();
  guard.allowed = true;
  storage.putObject.mockReset();
  storage.deleteObject.mockReset();
  nextpressRegistries.pageTypes.unregisterAddon("core");
  nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");
  registerCorePageTypes();
  nextpressRegistries.pageTypes.register(
    testAddon("blog", {
      pageTypes: [
        { name: "post", slug: "post", pageTemplate: {} },
        { name: "note", slug: "note" },
      ],
    })
  );
});

afterAll(closeTestDb);

test("a save stores the region content and uploads nothing", async () => {
  const tree = [region("main", [container(KEY)]), region("aside", [])];

  const result = await savePageTemplate({ pageType: "post", content: tree, styleSettings: {} });

  expect(result.ok).toBe(true);
  const stored = await findStoredTemplate("post", "page");
  expect(stored?.content).toEqual({ main: [container(KEY)], aside: [] });
  expect(stored?.elements).toEqual(["core:container"]);
  expect(stored?.templateOptions).toEqual({});
  expect(storage.putObject).not.toHaveBeenCalled();
});

test("a type that declares no page template is refused", async () => {
  const result = await savePageTemplate({ pageType: "note", content: [], styleSettings: {} });

  expect(result.ok).toBe(false);
  expect(await findStoredTemplate("note", "page")).toBeUndefined();
});

test("a caller without the capability writes nothing", async () => {
  guard.allowed = false;

  const result = await savePageTemplate({ pageType: "post", content: [], styleSettings: {} });

  expect(result.ok).toBe(false);
  expect(await findStoredTemplate("post", "page")).toBeUndefined();
});

test("a new page starts with the content and styles of its page template", async () => {
  const styleSettings = {
    viewports: { desktop: { [KEY]: { padding: { value: { default: { top: 10 } } } } } },
  };
  await savePageTemplate({ pageType: "post", content: [region("main", [container(KEY)])], styleSettings });

  const start = await newPageStart("post");

  expect(start.content).toEqual([container(KEY)]);
  expect(start.styleSettings).toEqual({ viewports: styleSettings.viewports, nodes: {} });
});

test("a type with no page template starts an empty page", async () => {
  expect(await newPageStart("note")).toEqual({ content: [], styleSettings: {} });
});
