import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";

// The bucket, the guard and revalidation are mocked.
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

const { saveLayout } = await import("NextPress/page-builder/templateActions");
const { findStoredTemplate } = await import("NextPress/db/queries/templates");
const { loadLayout } = await import("NextPress/templates/loadTemplates");

const UUID = "0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
const KEY = /^template\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.css$/;

function container(settings: Record<string, unknown> = {}): CanvasNode {
  return { key: `core:container-${UUID}`, elementId: "core:container", props: {}, settings, children: [] };
}

function padding(top: number): StyleMap {
  return { viewports: { desktop: { [`core:container-${UUID}`]: { padding: { value: { default: { top } } } } } } };
}

const RULE = `.np-${UUID}{padding-top:10px}`;

async function saved(styleSettings: StyleMap, pageType = "post") {
  const result = await saveLayout({ pageType, content: [container()], styleSettings });
  if (!result.ok) throw new Error(result.error);
}

beforeEach(async () => {
  await truncateAll();
  guard.allowed = true;
  storage.putObject.mockReset();
  storage.deleteObject.mockReset();
  nextpressRegistries.pageTypes.unregisterAddon("core");
  nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");
  registerCorePageTypes();
  nextpressRegistries.pageTypes.register(testAddon("blog", { pageTypes: [{ name: "post", slug: "post" }] }));
});

afterAll(closeTestDb);

test("a save stores content, derived elements and style settings", async () => {
  await saved(padding(10));

  const stored = await findStoredTemplate("post", "layout");
  expect(stored?.content).toHaveLength(1);
  expect(stored?.elements).toEqual(["core:container"]);
  expect(stored?.styleSettings).toEqual({ viewports: padding(10).viewports, nodes: {} });
  expect(stored?.source).toBe("blog");
});

test("a save uploads the minified CSS under a uuid before the row, and records the path", async () => {
  await saved(padding(10));

  const [key, body, contentType] = storage.putObject.mock.calls[0];
  expect(key).toMatch(KEY);
  expect(body).toBe(RULE);
  expect(contentType).toBe("text/css");
  const stored = await findStoredTemplate("post", "layout");
  expect(stored?.templateOptions.templateStylesheetPath).toMatch(new RegExp(`^${key}\\?v=[0-9a-f]{10}$`));
});

test("a save deletes the previous file after the write", async () => {
  await saved(padding(10));
  const previous = (await findStoredTemplate("post", "layout"))?.templateOptions.templateStylesheetPath;

  await saved(padding(20));

  expect(storage.deleteObject).toHaveBeenCalledWith(previous?.split("?")[0]);
  const next = (await findStoredTemplate("post", "layout"))?.templateOptions.templateStylesheetPath;
  expect(next?.split("?")[0]).not.toBe(previous?.split("?")[0]);
});

test("a save with no style values uploads nothing, clears the path and deletes the old file", async () => {
  await saved(padding(10));
  const previous = (await findStoredTemplate("post", "layout"))?.templateOptions.templateStylesheetPath;
  storage.putObject.mockClear();

  await saved({});

  expect(storage.putObject).not.toHaveBeenCalled();
  expect(storage.deleteObject).toHaveBeenCalledWith(previous?.split("?")[0]);
  expect((await findStoredTemplate("post", "layout"))?.templateOptions).toEqual({});
});

test("a failed upload leaves the row as it was", async () => {
  await saved(padding(10));
  const before = await findStoredTemplate("post", "layout");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  storage.putObject.mockRejectedValueOnce(new Error("r2 down"));

  const result = await saveLayout({ pageType: "post", content: [container({ a: 1 })], styleSettings: padding(30) });

  expect(result.ok).toBe(false);
  expect(await findStoredTemplate("post", "layout")).toEqual(before);
});

test("saving a fallback layout gives the type its own, and the next load sees it", async () => {
  expect((await loadLayout("post")).content.map((entry) => entry.elementId)).toContain("core:header");

  await saved({});

  expect((await loadLayout("post")).content.map((entry) => entry.elementId)).toEqual(["core:container"]);
  expect(await findStoredTemplate("page", "layout")).toBeUndefined();
});

test("saving the core layout changes what a fallback type renders", async () => {
  await loadLayout("post");

  await saved({}, "page");

  expect((await loadLayout("post")).content.map((entry) => entry.elementId)).toEqual(["core:container"]);
});

test("a caller without the capability writes nothing", async () => {
  guard.allowed = false;

  const result = await saveLayout({ pageType: "post", content: [container()], styleSettings: padding(10) });

  expect(result.ok).toBe(false);
  expect(await findStoredTemplate("post", "layout")).toBeUndefined();
  expect(storage.putObject).not.toHaveBeenCalled();
});

test("a page type that nothing registers is refused", async () => {
  const result = await saveLayout({ pageType: "ghost", content: [container()], styleSettings: {} });

  expect(result.ok).toBe(false);
  expect(await findStoredTemplate("ghost", "layout")).toBeUndefined();
});
