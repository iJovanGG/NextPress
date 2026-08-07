import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
import { testAddon } from "../../tests/helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";

// A layout with no region shows no page content, so the browser submits an
// empty array. The save must keep what is stored, and the styles of it.
vi.mock("NextPress/media/storage", () => ({ putObject: async () => {}, deleteObject: async () => {} }));
vi.mock("NextPress/db/client", async () => ({ db: (await import("../client")).testDb }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: "author" }),
}));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageTemplates: async () => true,
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserCreatePageOfType: async () => ({ canPublish: true }),
  canCurrentUserEditPage: async () => ({ canPublish: true }),
}));

const { savePage } = await import("NextPress/page-builder/actions");
const { saveLayout } = await import("NextPress/page-builder/templateActions");
const { pages } = await import("NextPress/db/schema/pages");

function node(key: string, elementId: string, settings: Record<string, unknown> = {}): CanvasNode {
  return { key, elementId, props: {}, settings, children: [] };
}

const REGION = node("main-region", "core:pagecontent", { name: "main" });
const HEADER = node("header-key", "core:header");
const TEXT = node("text-key", "core:text");

const TEXT_STYLES: StyleMap = {
  viewports: { desktop: { [TEXT.key]: { padding: { value: { default: { top: 4 } } } } } },
};

async function createPage(): Promise<number> {
  const result = await savePage({
    content: [TEXT],
    styleSettings: TEXT_STYLES,
    title: "About",
    slug: "about",
    status: "draft",
  });
  if (!result.ok) throw new Error(result.error);
  return result.page.id;
}

async function submitEmpty(id: number, content: CanvasNode[] = []) {
  const result = await savePage({ id, content, styleSettings: {}, title: "About", slug: "about", status: "draft" });
  if (!result.ok) throw new Error(result.error);
}

async function rowOf(id: number) {
  const [row] = await testDb.select().from(pages).where(eq(pages.id, id));
  return row;
}

beforeAll(() => {
  nextpressRegistries.pageTypes.register(
    testAddon("core", { pageTypes: [{ name: "page" }], pageOptionGroups: [], pageOptions: [] })
  );
});

beforeEach(async () => {
  await truncateAll();
  await seedUser("author");
  await saveLayout({ pageType: "page", content: [REGION], styleSettings: {} });
});

afterAll(async () => {
  nextpressRegistries.pageTypes.unregisterAddon("plugin:core");
  await closeTestDb();
});

test("a layout with a region stores the submitted content", async () => {
  const id = await createPage();

  await submitEmpty(id);

  expect((await rowOf(id)).content).toEqual([]);
});

test("a layout with no region keeps the stored content and its styles", async () => {
  const id = await createPage();
  await saveLayout({ pageType: "page", content: [HEADER], styleSettings: {} });

  await submitEmpty(id);

  const row = await rowOf(id);
  expect(row.content).toEqual([TEXT]);
  expect(row.styleSettings).toEqual({ viewports: TEXT_STYLES.viewports, nodes: {} });
});

test("a layout with no region ignores content that the browser submits", async () => {
  const id = await createPage();
  await saveLayout({ pageType: "page", content: [HEADER], styleSettings: {} });

  await submitEmpty(id, [node("other-key", "core:image")]);

  expect((await rowOf(id)).content).toEqual([TEXT]);
});
