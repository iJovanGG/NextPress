import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageTypes } from "../../tests/helpers/testAddon";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";
import type { CanvasNode } from "NextPress/documents/tree";

vi.mock("NextPress/media/storage", () => ({ putObject: async () => {}, deleteObject: async () => {} }));
vi.mock("NextPress/db/client", async () => ({ db: (await import("../client")).testDb }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: "admin", userRole: "admin" }),
}));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageTemplates: async () => true,
}));

const { saveLayout } = await import("NextPress/page-builder/templateActions");
const { findStoredTemplate } = await import("NextPress/db/queries/templates");

function region(key: string, name: string): CanvasNode {
  return { key, elementId: REGION_ELEMENT_ID, props: {}, settings: { name }, children: [] };
}

beforeEach(async () => {
  await truncateAll();
  nextpressRegistries.pageTypes.unregisterAddon("core");
  registerCorePageTypes();
});

afterAll(closeTestDb);

test("a layout with two regions of one name is rejected and not stored", async () => {
  const result = await saveLayout({
    pageType: "page",
    content: [region("a", "main"), region("b", "aside"), region("c", "main")],
    styleSettings: {},
  });

  expect(result).toEqual({ ok: false, error: 'More than one region is named "main". Give each region its own name.' });
  expect(await findStoredTemplate("page", "layout")).toBeUndefined();
});

test("a layout with regions of different names is stored", async () => {
  const result = await saveLayout({
    pageType: "page",
    content: [region("a", "main"), region("b", "aside")],
    styleSettings: {},
  });

  expect(result).toEqual({ ok: true });
});
