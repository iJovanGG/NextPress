import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import type { CanvasNode } from "NextPress/documents/tree";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";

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

const { savePageTemplate, saveLayout } = await import("NextPress/page-builder/templateActions");
const { findStoredTemplate } = await import("NextPress/db/queries/templates");
const { layoutDefault, loadLayout } = await import("NextPress/templates/loadTemplates");

const UUID = "0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";

function container(): CanvasNode {
  return { key: `core:container-${UUID}`, elementId: "core:container", props: {}, settings: {}, children: [] };
}

function mainRegion(children: CanvasNode[]): CanvasNode {
  return { key: "main-key", elementId: REGION_ELEMENT_ID, props: {}, settings: { name: "main" }, children };
}

const padding = {
  viewports: { desktop: { [`core:container-${UUID}`]: { padding: { value: { default: { top: 10 } } } } } },
};

// The same tree under other node keys, as a second build of the core layout gives.
function rekeyed(nodes: CanvasNode[]): CanvasNode[] {
  return nodes.map((node) => ({ ...node, key: `${node.key}-again`, children: rekeyed(node.children) }));
}

beforeEach(async () => {
  await truncateAll();
  guard.allowed = true;
  storage.putObject.mockReset();
  storage.deleteObject.mockReset();
  nextpressRegistries.pageTypes.unregisterAddon("core");
  nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");
  registerCorePageTypes();
  nextpressRegistries.pageTypes.register(testAddon("blog", { pageTypes: [{ name: "post", slug: "post", pageTemplate: {} }] }));
});

afterAll(closeTestDb);

async function savedLayout() {
  await saveLayout({ pageType: "post", content: [container()], styleSettings: padding });
}

async function saveDefaultLayout() {
  const { content, styleSettings } = await layoutDefault("post");
  return saveLayout({ pageType: "post", content: rekeyed(content), styleSettings });
}

test("a layout saved as its default removes the row", async () => {
  await savedLayout();

  const result = await saveDefaultLayout();

  expect(result.ok).toBe(true);
  expect(await findStoredTemplate("post", "layout")).toBeUndefined();
});

test("a layout saved as its default deletes the R2 file", async () => {
  await savedLayout();
  const path = (await findStoredTemplate("post", "layout"))?.templateOptions.templateStylesheetPath;

  await saveDefaultLayout();

  expect(storage.deleteObject).toHaveBeenCalledWith(path?.split("?")[0]);
});

test("after that save the layout loads from the default again", async () => {
  await savedLayout();
  await loadLayout("post");

  await saveDefaultLayout();

  expect((await loadLayout("post")).content.map((entry) => entry.elementId)).toContain("core:header");
});

test("a layout saved as its default writes nothing when it has no row", async () => {
  const result = await saveDefaultLayout();

  expect(result.ok).toBe(true);
  expect(await findStoredTemplate("post", "layout")).toBeUndefined();
  expect(storage.putObject).not.toHaveBeenCalled();
});

test("a layout that differs from the default is stored", async () => {
  await savedLayout();

  expect((await findStoredTemplate("post", "layout"))?.content).toHaveLength(1);
});

test("a layout with the default tree and other styles is stored", async () => {
  const content = rekeyed((await layoutDefault("post")).content);
  const styled = { viewports: { desktop: { [content[0].key]: { padding: { value: { default: { top: 10 } } } } } } };

  await saveLayout({ pageType: "post", content, styleSettings: styled });

  expect(await findStoredTemplate("post", "layout")).toBeDefined();
});

test("a page template saved as its default removes the row", async () => {
  await savePageTemplate({ pageType: "post", content: [mainRegion([container()])], styleSettings: padding });

  const result = await savePageTemplate({ pageType: "post", content: [mainRegion([])], styleSettings: {} });

  expect(result.ok).toBe(true);
  expect(await findStoredTemplate("post", "page")).toBeUndefined();
});

test("a caller without the capability changes nothing", async () => {
  await savedLayout();
  guard.allowed = false;

  const result = await saveDefaultLayout();

  expect(result.ok).toBe(false);
  expect((await findStoredTemplate("post", "layout"))?.content).toHaveLength(1);
  expect(storage.deleteObject).not.toHaveBeenCalled();
});
