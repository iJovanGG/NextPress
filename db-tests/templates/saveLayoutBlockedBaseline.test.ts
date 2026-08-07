import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import type { CanvasNode } from "NextPress/documents/tree";

vi.mock("NextPress/media/storage", () => ({
  putObject: async () => {},
  deleteObject: async () => {},
}));
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: "editor-1", userRole: "editor" }),
}));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageTemplates: async () => true,
}));

const { saveLayout } = await import("NextPress/page-builder/templateActions");
const { findStoredTemplate, saveTemplateContent } = await import("NextPress/db/queries/templates");

const GATED = "gate:gated";

function gated(): CanvasNode {
  return { key: "gated-key", elementId: GATED, props: {}, settings: {}, children: [] };
}

beforeEach(async () => {
  await truncateAll();
  nextpressRegistries.pageTypes.unregisterAddon("core");
  nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");
  nextpressRegistries.elements.unregisterAddon("plugin:gate");
  registerCorePageTypes();
  nextpressRegistries.pageTypes.register(testAddon("blog", { pageTypes: [{ name: "post", slug: "post", pageTemplate: {} }] }));
  nextpressRegistries.elements.register(testAddon("gate", { pageElements: [{ name: "gated", requiredRoles: ["admin"] }] }));
});

afterAll(closeTestDb);

test("a blocked node that only the core layout holds counts as added to another type", async () => {
  await saveTemplateContent("page", "layout", "core", [gated()], {}, {});

  const result = await saveLayout({ pageType: "post", content: [gated()], styleSettings: {} });

  expect(result.ok).toBe(false);
  expect(await findStoredTemplate("post", "layout")).toBeUndefined();
});

test("a blocked node that the type's own stored layout holds passes unchanged", async () => {
  await saveTemplateContent("post", "layout", "plugin:blog", [gated()], {}, {});

  const result = await saveLayout({ pageType: "post", content: [gated()], styleSettings: {} });

  expect(result.ok).toBe(true);
});
