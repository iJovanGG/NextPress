import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "./client";
import { CORE_DIR, registerCorePageTypes } from "../tests/helpers/testAddon";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { ARCHIVE, CORE_ARCHIVE, LAYOUT } from "NextPress/registries/types/templates";
import type { CanvasNode } from "NextPress/documents/tree";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("./client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: AUTHOR }),
}));
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageOptions: async () => true,
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserCreatePageOfType: async () => ({ canPublish: true }),
  canCurrentUserEditPage: async () => ({ canPublish: true }),
  canCurrentUserPurgePage: async () => true,
  canCurrentUserDeletePage: async () => true,
  canCurrentUserUseBuilder: async () => true,
}));

const AUTHOR = "author";

const { savePage } = await import("NextPress/page-builder/actions");
const { setSpecialType } = await import("NextPress/special-pages/assignSpecialPage");
const { getSpecialPage } = await import("NextPress/special-pages/lookupSpecialPage");
const { resolveRoute } = await import("NextPress/routing/resolveRoute");
const { trashPages } = await import("../app/cpanel/(panel)/pages/deleteActions");
const { saveSpecialPages } = await import("../app/cpanel/(panel)/options/special-pages/actions");
const { saveTemplateContent } = await import("NextPress/db/queries/templates");
const { pageContentTransaction } = await import("NextPress/page-content/pageContentNotify");
const { loadLayout, loadRenderLayout } = await import("NextPress/templates/loadTemplates");
const { loadRenderArchiveLayout } = await import("NextPress/templates/loadArchiveLayout");
const { pages } = await import("NextPress/db/schema/pages");
const { templates } = await import("NextPress/db/schema/templates");

beforeAll(() => {
  registerCorePageTypes();
  nextpressRegistries.specialPages.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, specialPages: CORE_SPECIAL_PAGES },
  });
});

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

async function publishedPage(title: string, slug: string) {
  const saved = await savePage({ content: [], title, slug, status: "published" });
  if (!saved.ok) throw new Error(saved.error);
  return saved.page;
}

function makeHome(pageId: number) {
  return pageContentTransaction((tx) => setSpecialType(pageId, "home", tx));
}

function tree(elementId: string): CanvasNode[] {
  return [{ key: elementId, elementId, props: {}, settings: {}, children: [] }];
}

async function titleAt(path: string): Promise<string | undefined> {
  const route = await resolveRoute(path.split("/"));
  return route?.kind === "page" ? route.page.title : undefined;
}

test("a builder save shows on the next render read of the page", async () => {
  const about = await publishedPage("About", "about");
  expect(await titleAt("about")).toBe("About");

  await savePage({ id: about.id, content: [], title: "About us", slug: "about", status: "published" });

  expect(await titleAt("about")).toBe("About us");
});

test("repeated render reads come from the cache, not the database", async () => {
  const home = await publishedPage("Welcome", "welcome");
  await makeHome(home.id);
  expect((await getSpecialPage("home"))?.title).toBe("Welcome");

  // Past the write paths, so no purge runs.
  await testDb.update(pages).set({ title: "Changed in the database" }).where(eq(pages.id, home.id));

  expect((await getSpecialPage("home"))?.title).toBe("Welcome");
});

test("a trashed Home page stops showing at once", async () => {
  const home = await publishedPage("Welcome", "welcome");
  await makeHome(home.id);
  expect(await getSpecialPage("home")).not.toBeNull();

  expect(await trashPages([home.id])).toEqual({ ok: true });

  expect(await getSpecialPage("home")).toBeNull();
});

test("a new Home page shows at once after the old one was read", async () => {
  const welcome = await publishedPage("Welcome", "welcome");
  const about = await publishedPage("About", "about");
  await makeHome(welcome.id);
  expect((await getSpecialPage("home"))?.title).toBe("Welcome");

  const form = new FormData();
  form.set("home", String(about.id));
  expect(await saveSpecialPages({}, form)).toEqual({ message: "Saved." });

  expect((await getSpecialPage("home"))?.title).toBe("About");
});

test("a saved layout reaches the next render", async () => {
  const save = (content: CanvasNode[]) =>
    pageContentTransaction((tx) => saveTemplateContent("page", LAYOUT, "test", content, {}, {}, tx));

  await save(tree("core:first"));
  expect((await loadRenderLayout("page")).content).toEqual(tree("core:first"));

  await save(tree("core:second"));
  expect((await loadRenderLayout("page")).content).toEqual(tree("core:second"));
});

test("the builder reads the stored layout past the cache", async () => {
  await pageContentTransaction((tx) => saveTemplateContent("page", LAYOUT, "test", tree("core:first"), {}, {}, tx));
  await loadRenderLayout("page");

  // Past the write paths, as another server writes.
  await testDb
    .update(templates)
    .set({ content: tree("core:second") })
    .where(and(eq(templates.target, "page"), eq(templates.type, LAYOUT)));

  expect((await loadLayout("page")).content).toEqual(tree("core:second"));
  expect((await loadRenderLayout("page")).content).toEqual(tree("core:first"));
});

test("a saved archive layout reaches the next render", async () => {
  const save = (content: CanvasNode[]) =>
    pageContentTransaction((tx) => saveTemplateContent(CORE_ARCHIVE, ARCHIVE, "test", content, {}, {}, tx));

  await save(tree("core:first"));
  expect((await loadRenderArchiveLayout(CORE_ARCHIVE)).content).toEqual(tree("core:first"));

  await save(tree("core:second"));
  expect((await loadRenderArchiveLayout(CORE_ARCHIVE)).content).toEqual(tree("core:second"));
});
