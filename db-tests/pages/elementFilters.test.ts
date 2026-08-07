import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, truncateAll } from "../client";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";
import type { CanvasNode } from "NextPress/documents/tree";
import { LAYOUT, PAGE } from "NextPress/registries/types/templates";

vi.mock("NextPress/media/storage", () => ({
  putObject: async () => {},
  deleteObject: async () => {},
}));
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const session = vi.hoisted(() => ({ role: "admin" }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: "author", userRole: session.role }),
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserCreatePageOfType: async () => ({ canPublish: true }),
  canCurrentUserEditPage: async () => ({ canPublish: true }),
}));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageTemplates: async () => true,
}));

const { savePage } = await import("NextPress/page-builder/actions");
const { saveLayout, savePageTemplate } = await import("NextPress/page-builder/templateActions");
const { findPageById, findPageBySlug } = await import("NextPress/db/queries/pages");
const { findStoredTemplate } = await import("NextPress/db/queries/templates");

const FREE = "gated:free";

function node(key: string, patch: Partial<CanvasNode> = {}): CanvasNode {
  return { key, elementId: FREE, props: {}, settings: {}, children: [], ...patch };
}

const valid = { mode: "include", expression: "user?.role === 'admin'" } as const;
const invalid = { mode: "omit", expression: "user.role = 'x'" } as const;
const REJECTED = { ok: false, error: expect.stringContaining("Free box") };

beforeEach(async () => {
  await truncateAll();
  await seedUser("author");
  nextpressRegistries.pageTypes.unregisterAddon("core");
  registerCorePageTypes();
  nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");
  nextpressRegistries.pageTypes.register(
    testAddon("blog", { pageTypes: [{ name: "post", slug: "post", pageTemplate: {} }] })
  );
  nextpressRegistries.elements.unregisterAddon("plugin:gated");
  nextpressRegistries.elements.register(testAddon("gated", { pageElements: [{ name: "free", label: "Free box" }] }));
});

afterAll(closeTestDb);

const region = (children: CanvasNode[]) =>
  node("main-key", { elementId: REGION_ELEMENT_ID, settings: { name: "main" }, children });

test("savePage rejects an invalid filter, names the element, and writes nothing", async () => {
  const result = await savePage({ content: [node("a", { children: [node("b", { filter: invalid })] })], title: "T", slug: "t", status: "draft" });
  expect(result).toEqual(REJECTED);
  expect(await findPageBySlug("t", "page")).toBeUndefined();
});

test("savePage keeps a valid filter unchanged", async () => {
  const result = await savePage({ content: [node("a", { filter: valid })], title: "T", slug: "t", status: "draft" });
  if (!result.ok) throw new Error(result.error);
  expect((await findPageById(result.page.id))?.content).toEqual([node("a", { filter: valid })]);
});

test("saveLayout rejects an invalid filter and keeps a valid one", async () => {
  expect(await saveLayout({ pageType: "page", content: [node("a", { filter: invalid })], styleSettings: {} })).toEqual(REJECTED);
  expect(await findStoredTemplate("page", LAYOUT)).toBeUndefined();

  expect((await saveLayout({ pageType: "page", content: [node("a", { filter: valid })], styleSettings: {} })).ok).toBe(true);
  expect((await findStoredTemplate("page", LAYOUT))?.content).toEqual([node("a", { filter: valid })]);
});

test("savePageTemplate rejects an invalid filter and keeps a valid one", async () => {
  expect(await savePageTemplate({ pageType: "post", content: [region([node("a", { filter: invalid })])], styleSettings: {} })).toEqual(REJECTED);
  expect(await findStoredTemplate("post", PAGE)).toBeUndefined();

  expect((await savePageTemplate({ pageType: "post", content: [region([node("a", { filter: valid })])], styleSettings: {} })).ok).toBe(true);
  expect((await findStoredTemplate("post", PAGE))?.content).toEqual([node("a", { filter: valid })]);
});

test("a filter nested too deeply is rejected by all three save actions", async () => {
  const deep = { mode: "omit", expression: `a${"&&a".repeat(200000)}` } as const;
  const bad = [node("a", { filter: deep })];
  expect(await savePage({ content: bad, title: "T", slug: "t", status: "draft" })).toEqual(REJECTED);
  expect(await saveLayout({ pageType: "page", content: bad, styleSettings: {} })).toEqual(REJECTED);
  expect(await savePageTemplate({ pageType: "post", content: [region(bad)], styleSettings: {} })).toEqual(REJECTED);
});
