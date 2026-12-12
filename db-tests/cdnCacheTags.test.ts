import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "./client";
import { CORE_DIR, registerCorePageElements, registerCorePageTypes, testAddon } from "../tests/helpers/testAddon";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_SPECIAL_PAGES } from "NextPress/special-pages/coreSpecialPages";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_ARCHIVE_LAYOUT_DEFAULT } from "NextPress/page-types/corePageTypes";
import { CORE_ARCHIVE } from "NextPress/registries/types/templates";
import type { CanvasNode } from "NextPress/documents/tree";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("./client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

// `after` runs its callback when the test awaits `finishAfter`, which stands for the end of the response.
const afterCallbacks: (() => Promise<void> | void)[] = [];
vi.mock("next/server", () => ({
  after: (callback: () => Promise<void> | void) => afterCallbacks.push(callback),
}));

// The proxy sets this request header when the path has stored tags at the start of the request.
let taggedFlag = false;
vi.mock("next/headers", () => ({
  headers: async () => new Headers(taggedFlag ? { "x-nextpress-cdn-tagged": "1" } : {}),
}));

let signedIn = false;
vi.mock("NextPress/request-store/requestUser", () => ({
  currentRequestUser: async () => (signedIn ? { userId: AUTHOR, role: "admin", caps: new Set() } : undefined),
}));
vi.mock("NextPress/authentication/currentUser", () => ({
  currentUser: async () => ({ userId: AUTHOR, userRole: "admin" }),
}));
let canManageOptions = true;
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageOptions: async () => canManageOptions,
  canCurrentUserManageTemplates: async () => true,
  canCurrentUserManageMenus: async () => true,
  canCurrentUserManagePlugins: async () => true,
}));
vi.mock("NextPress/guards/taxonomyGuards", () => ({
  allowedTaxonomy: async (name: string) => nextpressRegistries.taxonomies.getRoutable(name),
}));
// The addon managers load and run addon code; the purge is the action's own step.
const addonResult = async (name: string) => ({ ok: true, name });
vi.mock("NextPress/addons/managers/addonManager", () => ({
  activatePlugin: addonResult,
  deactivatePlugin: addonResult,
  reloadPlugin: addonResult,
  activateTheme: addonResult,
  reloadTheme: addonResult,
}));
vi.mock("NextPress/addons/managers/deleteManager", () => ({
  deletePlugin: addonResult,
  deleteTheme: addonResult,
}));
vi.mock("NextPress/addons/managers/installManager", () => ({
  installPlugin: addonResult,
  installTheme: addonResult,
}));
vi.mock("NextPress/addons/logAddonAction", () => ({ logAddonAction: async () => {} }));
vi.mock("NextPress/media/storage", () => ({
  putObject: async () => {},
  deleteObject: async () => {},
}));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserCreatePageOfType: async () => ({ canPublish: true }),
  canCurrentUserEditPage: async () => ({ canPublish: true }),
  canCurrentUserPurgePage: async () => true,
  canCurrentUserDeletePage: async () => true,
  canCurrentUserUseBuilder: async () => true,
}));

const AUTHOR = "author";

const taxonomyCapabilities = {
  manage: "manage_terms",
  edit: "manage_terms",
  delete: "manage_terms",
  assign: "manage_terms",
};

const { savePage, purgePageCdn } = await import("NextPress/page-builder/actions");
const { trashPages } = await import("../app/cpanel/(panel)/pages/deleteActions");
const { default: CmsPage } = await import("../app/[...slug]/page");
const { saveLayout, saveArchiveLayout, savePageTemplate } = await import("NextPress/page-builder/templateActions");
const { createMenu, saveMenu, deleteMenu } = await import("../app/cpanel/(panel)/menus/actions");
const { createTermAction, updateTermAction, deleteTermAction } = await import("../app/cpanel/(panel)/taxonomies/[name]/actions");
const { saveSpecialPages } = await import("../app/cpanel/(panel)/options/special-pages/actions");
const { setSpecialType } = await import("NextPress/special-pages/assignSpecialPage");
const { pageContentTransaction } = await import("NextPress/page-content/pageContentNotify");
const plugins = await import("../app/cpanel/(panel)/plugins/actions");
const themes = await import("../app/cpanel/(panel)/themes/actions");
const { saveThemeVariables } = await import("../app/cpanel/(panel)/themes/variables/actions");
const { saveBasicOptions } = await import("../app/cpanel/(panel)/options/actions");
const { saveSeoOptions } = await import("../app/cpanel/(panel)/options/seo/actions");
const { renderSpecialPage } = await import("NextPress/routing/specialPublicPage");
const { addTaxonomyRoute } = await import("NextPress/db/queries/routes");
const { createTerm } = await import("NextPress/db/queries/terms");
const { routeCdnTags } = await import("NextPress/db/schema/routeCdnTags");
const { getPagesByPageType, getPagesForTerm, getPagesForTaxonomy } = await import("NextPress/db/queries/pageLookup");
const { addCdnTag, purgeCdnTag } = await import("NextPress/cdn/cdnTags");
const { cdnPurgeActions } = await import("NextPress/db/schema/cdnPurgeActions");
const { purgeCdnEverything } = await import("../app/cpanel/(panel)/options/cdn/actions");
const { runWithRequest } = await import("NextPress/request-store/requestStore");
const { createForm } = await import("NextPress/forms/server/createForm");
const { saveForm } = await import("NextPress/forms/server/saveForm");
const { deleteForm } = await import("NextPress/forms/server/deleteForm");
const { applyFormInvalidationPayload } = await import("NextPress/forms/server/formChanges");
const { DEFAULT_FORM_OPTIONS } = await import("NextPress/forms/shared/formOptions");
const { NO_CDN_CACHE_OPTION } = await import("NextPress/page-types/commonPageOptions");

beforeAll(() => {
  registerCorePageTypes();
  registerCorePageElements();
  nextpressRegistries.specialPages.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, specialPages: CORE_SPECIAL_PAGES },
  });
  nextpressRegistries.taxonomies.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, coreArchiveLayout: { content: CORE_ARCHIVE_LAYOUT_DEFAULT } },
  });
  nextpressRegistries.pageTypes.register(
    testAddon("blog", { pageTypes: [{ name: "post", slug: "post", pageTemplate: {} }] })
  );
  nextpressRegistries.taxonomies.register(
    testAddon("tax", {
      taxonomies: [
        { name: "category", pluralLabel: "Categories", routable: true, slug: "category", pageTypes: ["page"], capabilities: taxonomyCapabilities },
      ],
    })
  );
  nextpressRegistries.targetTypes.sync({
    pageTypes: ["page", "post"],
    taxonomies: nextpressRegistries.taxonomies.ownedBy("plugin:tax"),
  });
});

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
  await addTaxonomyRoute("category", "category", "Categories");
  signedIn = false;
  taggedFlag = false;
  canManageOptions = true;
  afterCallbacks.length = 0;
  process.env.CDN_CACHE = "1";
  process.env.CLOUDFLARE_CACHE_PURGE_TOKEN = "token";
  process.env.CLOUDFLARE_ZONE_ID = "zone";
});

afterAll(closeTestDb);

async function publishedPage(title: string, slug: string) {
  const saved = await savePage({ content: [], title, slug, status: "published" });
  if (!saved.ok) throw new Error(saved.error);
  return saved.page;
}

// Renders the catch-all route for a path as far as React would, then ends the response.
// `beforeResponseEnds` runs after the page is rendered and before the response ends: a change then.
async function renderPath(path: string, beforeResponseEnds?: () => Promise<void>): Promise<void> {
  const slug = path.split("/").filter(Boolean);
  let element: any = await CmsPage({
    params: Promise.resolve({ slug }),
    searchParams: Promise.resolve({}),
  });
  while (typeof element?.type === "function") element = await element.type(element.props);
  await beforeResponseEnds?.();
  await Promise.all(afterCallbacks.splice(0).map((callback) => callback()));
}

async function tagsAt(path: string): Promise<string[] | undefined> {
  const rows = await testDb.select().from(routeCdnTags);
  return rows.find((row) => row.urlPath === path)?.tags.sort();
}

async function savedPaths(): Promise<string[]> {
  const rows = await testDb.select().from(routeCdnTags);
  return rows.map((row) => row.urlPath).sort();
}

async function queuedPurges(): Promise<string[]> {
  const found = await testDb.select({ action: cdnPurgeActions.action }).from(cdnPurgeActions);
  return found.map((row) => row.action).sort();
}

// The tags that purge a url: a page save also queues the page list tags.
async function queuedUrlPurges(): Promise<string[]> {
  const queued = await queuedPurges();
  return queued.filter((action) => action.startsWith("path:") || action === "homepage");
}

async function seedRow(urlPath: string, tags: string[] = ["pageType:page"]) {
  await testDb.insert(routeCdnTags).values({ urlPath, tags });
}

test("a published page records its page type and layout tags for its path", async () => {
  await publishedPage("About", "about");

  await renderPath("/about");

  expect(await tagsAt("/about")).toEqual(["layout:page", "pageType:page"]);
});

test("a page with the no CDN cache option records no tags", async () => {
  const saved = await savePage({
    content: [],
    title: "About",
    slug: "about",
    status: "published",
    meta: { [NO_CDN_CACHE_OPTION]: true },
  });
  if (!saved.ok) throw new Error(saved.error);

  await renderPath("/about");

  expect(await tagsAt("/about")).toBeUndefined();
});

test("a second render replaces the tags of the path", async () => {
  await publishedPage("About", "about");
  await seedRow("/about", ["menu:old"]);

  await renderPath("/about");

  expect(await tagsAt("/about")).toEqual(["layout:page", "pageType:page"]);
});

test("with the tagged flag, a render replaces the stored tags and queues nothing", async () => {
  await publishedPage("About", "about");
  await seedRow("/about", ["old:tag"]);
  await testDb.delete(cdnPurgeActions);
  taggedFlag = true;

  await renderPath("/about");

  expect(await tagsAt("/about")).toEqual(["layout:page", "pageType:page"]);
  expect(await queuedPurges()).toEqual([]);
});

test("with the tagged flag, stored tags deleted during the render are not written again and the path is queued", async () => {
  await publishedPage("About", "about");
  await seedRow("/about", ["old:tag"]);
  await testDb.delete(cdnPurgeActions);
  taggedFlag = true;

  await renderPath("/about", () => testDb.delete(routeCdnTags).then(() => {}));

  expect(await savedPaths()).toEqual([]);
  expect(await queuedPurges()).toEqual(["path:/about"]);
});

test("with the tagged flag, stored tags of the home page deleted during the render queue homepage", async () => {
  const welcome = await publishedPage("Welcome", "welcome");
  await pageContentTransaction((tx) => setSpecialType(welcome.id, "home", tx));
  await seedRow("/", ["old:tag"]);
  await testDb.delete(cdnPurgeActions);
  taggedFlag = true;

  let element: any = await renderSpecialPage("home", {});
  while (typeof element?.type === "function") element = await element.type(element.props);
  await testDb.delete(routeCdnTags);
  await Promise.all(afterCallbacks.splice(0).map((callback) => callback()));

  expect(await queuedPurges()).toEqual(["homepage"]);
});

test("without the tagged flag, a render writes its tags and queues nothing", async () => {
  await publishedPage("About", "about");
  await testDb.delete(cdnPurgeActions);

  await renderPath("/about");

  expect(await tagsAt("/about")).toEqual(["layout:page", "pageType:page"]);
  expect(await queuedPurges()).toEqual([]);
});

test("a draft page is a 404 and records nothing", async () => {
  const saved = await savePage({ content: [], title: "Soon", slug: "soon", status: "draft" });
  expect(saved.ok).toBe(true);

  await expect(renderPath("/soon")).rejects.toThrow();

  expect(await savedPaths()).toEqual([]);
});

test("a missing path is a 404 and records nothing", async () => {
  await expect(renderPath("/nothing-here")).rejects.toThrow();

  expect(await savedPaths()).toEqual([]);
});

test("an old url that redirects records nothing", async () => {
  const about = await publishedPage("About", "about");
  await savePage({ id: about.id, content: [], title: "About", slug: "about-us", status: "published" });

  await expect(renderPath("/about")).rejects.toThrow();

  expect(await savedPaths()).toEqual([]);
});

test("a signed-in render records nothing", async () => {
  await publishedPage("About", "about");
  signedIn = true;

  await renderPath("/about");

  expect(await savedPaths()).toEqual([]);
});

test("addCdnTag stores a repeated tag once and does nothing outside a render", async () => {
  const cdnTags = new Set<string>();
  const context = { requestId: "r", data: {}, cdnTags };

  addCdnTag("menu", "main");
  runWithRequest(context, () => {
    addCdnTag("menu", "main");
    addCdnTag("menu", "main");
  });

  expect([...cdnTags]).toEqual(["menu:main"]);
});

test("addCdnTag rejects the reserved name path, in a render or outside one", () => {
  const context = { requestId: "r", data: {}, cdnTags: new Set<string>() };

  expect(() => addCdnTag("path", "/blog")).toThrow();
  runWithRequest(context, () => expect(() => addCdnTag("path", "/blog")).toThrow());
  expect(context.cdnTags.size).toBe(0);
});

test("a content save deletes the row of the page and keeps other rows", async () => {
  const about = await publishedPage("About", "about");
  await seedRow("/about");
  await seedRow("/contact");

  await savePage({ id: about.id, content: [], title: "About us", slug: "about", status: "published" });

  expect(await savedPaths()).toEqual(["/contact"]);
});

test("a slug change also deletes the rows of the pages under the old and the new url", async () => {
  const about = await publishedPage("About", "about");
  await seedRow("/about/team");
  await seedRow("/about-us/team");
  await seedRow("/about-other");

  await savePage({ id: about.id, content: [], title: "About", slug: "about-us", status: "published" });

  expect(await savedPaths()).toEqual(["/about-other"]);
});

test("a slug change deletes the rows of the old and the new url", async () => {
  const about = await publishedPage("About", "about");
  await seedRow("/about");
  await seedRow("/about-us");
  await seedRow("/contact");

  await savePage({ id: about.id, content: [], title: "About", slug: "about-us", status: "published" });

  expect(await savedPaths()).toEqual(["/contact"]);
});

test("a page save queues the path tag of its url", async () => {
  await publishedPage("About", "about");

  expect(await queuedUrlPurges()).toEqual(["path:/about"]);
});

test("a slug change queues the path tags of the old and the new url", async () => {
  const about = await publishedPage("About", "about");
  await testDb.delete(cdnPurgeActions);

  await savePage({ id: about.id, content: [], title: "About", slug: "about-us", status: "published" });

  expect(await queuedUrlPurges()).toEqual(["path:/about", "path:/about-us"]);
});

test("trashing a published page queues its path tag", async () => {
  const about = await publishedPage("About", "about");
  await testDb.delete(cdnPurgeActions);

  await trashPages([about.id]);

  expect(await queuedUrlPurges()).toEqual(["path:/about"]);
});

test("a special page assignment queues homepage for the home page", async () => {
  const welcome = await publishedPage("Welcome", "welcome");
  const about = await publishedPage("About", "about");
  await pageContentTransaction((tx) => setSpecialType(welcome.id, "home", tx));
  await testDb.delete(cdnPurgeActions);

  const form = new FormData();
  form.set("home", String(about.id));
  await saveSpecialPages({}, form);

  expect(await queuedUrlPurges()).toEqual(["homepage", "path:/about", "path:/welcome"]);
});

test("trashing a published page deletes its row", async () => {
  const about = await publishedPage("About", "about");
  await seedRow("/about");
  await seedRow("/contact");

  await trashPages([about.id]);

  expect(await savedPaths()).toEqual(["/contact"]);
});

test("saving or trashing a draft deletes nothing", async () => {
  const draft = await savePage({ content: [], title: "Soon", slug: "soon", status: "draft" });
  if (!draft.ok) throw new Error(draft.error);
  await seedRow("/contact");

  await savePage({ id: draft.page.id, content: [], title: "Soon!", slug: "soon", status: "draft" });
  await trashPages([draft.page.id]);

  expect(await savedPaths()).toEqual(["/contact"]);
});

function tree(elementId: string): CanvasNode[] {
  return [{ key: elementId, elementId, props: {}, settings: {}, children: [] }];
}

async function seedTerm(title: string) {
  const result = await createTerm({ name: "category" }, { title, slug: "", parentId: null });
  if ("error" in result) throw new Error(result.error);
}

test("an archive records its tags for the base path, also for ?page=2", async () => {
  await seedTerm("News");

  await renderPath("/category/news");

  expect(await tagsAt("/category/news")).toEqual(["archiveLayout:*", "archiveLayout:category", "pageList:page"]);
});

test("a layout save deletes the rows of its layout and its page type", async () => {
  await seedRow("/a", ["layout:page", "pageType:page"]);
  await seedRow("/b", ["layout:blog"]);
  await seedRow("/c", ["pageType:blog"]);
  await seedRow("/d", ["pageType:other", "layout:other"]);

  const saved = await saveLayout({ pageType: "page", content: tree("core:container"), styleSettings: {} });
  expect(saved).toEqual({ ok: true });

  expect(await savedPaths()).toEqual(["/b", "/c", "/d"]);
});

test("a layout save of one page type keeps the rows of other page types", async () => {
  await seedRow("/a", ["pageType:page", "layout:page"]);
  await seedRow("/b", ["pageType:other", "layout:other"]);

  await saveLayout({ pageType: "page", content: tree("core:container"), styleSettings: {} });

  expect(await savedPaths()).toEqual(["/b"]);
});

test("an archive layout save deletes the rows of that archive layout only", async () => {
  await seedRow("/category/news", ["archiveLayout:*", "archiveLayout:category"]);
  await seedRow("/category/old", ["archiveLayout:*", "archiveLayout:category"]);
  await seedRow("/about", ["layout:page"]);

  const saved = await saveArchiveLayout({ pageType: "category", content: tree("core:container"), styleSettings: {} });
  expect(saved).toEqual({ ok: true });

  expect(await savedPaths()).toEqual(["/about"]);
});

test("a core archive layout save deletes the rows that the core archive layout renders", async () => {
  await seedRow("/category/news", ["archiveLayout:*", "archiveLayout:category"]);
  await seedRow("/tag/x", ["archiveLayout:tag"]);

  await saveArchiveLayout({ pageType: CORE_ARCHIVE, content: tree("core:container"), styleSettings: {} });

  expect(await savedPaths()).toEqual(["/tag/x"]);
});

test("a layout save queues a purge of its layout tag and its page type tag", async () => {
  await saveLayout({ pageType: "page", content: tree("core:container"), styleSettings: {} });

  expect(await queuedPurges()).toEqual(["layout:page", "pageType:page"]);
});

test("a menu change queues a purge of its menu tag", async () => {
  await createMenu("footer");

  expect(await queuedPurges()).toEqual(["menu:footer"]);
});

test("a purged tag value is URL-encoded in the queued action", async () => {
  await purgeCdnTag("menu", "main menu");

  expect(await queuedPurges()).toEqual(["menu:main%20menu"]);
});

test("nothing is queued while the CDN purge is off", async () => {
  delete process.env.CLOUDFLARE_ZONE_ID;

  await createMenu("footer");

  expect(await queuedPurges()).toEqual([]);
});

test("the page cache button deletes the rows of the page and its subpages and queues its path tag", async () => {
  const page = await publishedPage("About", "about");
  await testDb.delete(cdnPurgeActions);
  await seedRow("/about");
  await seedRow("/about/team");
  await seedRow("/other");

  const result = await purgePageCdn(page.id);

  expect(result).toEqual({ queuedWithinSeconds: expect.any(Number) });
  expect(await savedPaths()).toEqual(["/other"]);
  expect(await queuedPurges()).toEqual(["path:/about"]);
});

test("the page cache button refuses while the CDN purge is off", async () => {
  const page = await publishedPage("About", "about");
  await seedRow("/about");
  delete process.env.CLOUDFLARE_ZONE_ID;

  const result = await purgePageCdn(page.id);

  expect(result).toEqual({ error: "CDN is not enabled for this site." });
  expect(await savedPaths()).toEqual(["/about"]);
});

test("a page template save deletes nothing", async () => {
  await seedRow("/a", ["layout:post", "pageType:post"]);

  const saved = await savePageTemplate({ pageType: "post", content: tree("core:container"), styleSettings: {} });
  expect(saved).toEqual({ ok: true });

  expect(await savedPaths()).toEqual(["/a"]);
});

function menuLayout(menuName: string): CanvasNode[] {
  return [{ key: "menu", elementId: "core:menu", props: {}, settings: { menu: menuName }, children: [] }];
}

test("a page that shows a menu records the menu, also when the menu does not exist", async () => {
  await publishedPage("About", "about");
  await saveLayout({ pageType: "page", content: menuLayout("footer"), styleSettings: {} });

  await renderPath("/about");

  expect(await tagsAt("/about")).toEqual(["layout:page", "menu:footer", "pageType:page"]);
});

function formLayout(settings: Record<string, unknown>): CanvasNode[] {
  return [{ key: "form", elementId: "core:form", props: {}, settings, children: [] }];
}

test("a page that shows a form records the form, also when the form does not exist", async () => {
  await publishedPage("About", "about");
  await saveLayout({ pageType: "page", content: formLayout({ form: 99 }), styleSettings: {} });

  await renderPath("/about");

  expect(await tagsAt("/about")).toEqual(["form:99", "layout:page", "pageType:page"]);
});

test("a page that shows an existing form records the form", async () => {
  const created = await createForm("Contact");
  if (!created.ok) throw new Error(created.error);
  await publishedPage("About", "about");
  await saveLayout({ pageType: "page", content: formLayout({ form: created.form.id }), styleSettings: {} });

  await renderPath("/about");

  expect(await tagsAt("/about")).toEqual([`form:${created.form.id}`, "layout:page", "pageType:page"]);
});

test("a form element with no selected form records no form tag", async () => {
  await publishedPage("About", "about");
  await saveLayout({ pageType: "page", content: formLayout({}), styleSettings: {} });

  await renderPath("/about");

  expect(await tagsAt("/about")).toEqual(["layout:page", "pageType:page"]);
});

const formInput = { title: "Contact", name: "contact", submitLabel: "Send", fields: [], options: DEFAULT_FORM_OPTIONS };

async function createdFormId(): Promise<number> {
  const created = await createForm("Contact");
  if (!created.ok) throw new Error(created.error);
  return created.form.id;
}

async function seedFormRows(id: number) {
  await testDb.delete(routeCdnTags);
  await seedRow("/a", [`form:${id}`]);
  await seedRow("/b", [`form:${id}`, "menu:footer"]);
  await seedRow("/c", ["form:0"]);
}

test("creating a form queues a purge of its form tag", async () => {
  const id = await createdFormId();

  expect(await queuedPurges()).toEqual([`form:${id}`]);
});

test("saving a form deletes the rows of that form only and queues its form tag", async () => {
  const id = await createdFormId();
  await testDb.delete(cdnPurgeActions);
  await seedFormRows(id);

  const saved = await saveForm({ ...formInput, id });
  expect(saved.ok).toBe(true);

  expect(await savedPaths()).toEqual(["/c"]);
  expect(await queuedPurges()).toEqual([`form:${id}`]);
});

test("deleting a form deletes the rows of that form only and queues its form tag", async () => {
  const id = await createdFormId();
  await testDb.delete(cdnPurgeActions);
  await seedFormRows(id);

  await deleteForm(id);

  expect(await savedPaths()).toEqual(["/c"]);
  expect(await queuedPurges()).toEqual([`form:${id}`]);
});

test("the form invalidation of the other instances queues no purge", async () => {
  const id = await createdFormId();
  await testDb.delete(cdnPurgeActions);

  await applyFormInvalidationPayload([id]);

  expect(await queuedPurges()).toEqual([]);
});

test("creating, saving and deleting a menu delete the rows of that menu only", async () => {
  const seedMenuRows = async () => {
    await testDb.delete(routeCdnTags);
    await seedRow("/a", ["menu:footer"]);
    await seedRow("/b", ["menu:footer", "menu:side"]);
    await seedRow("/c", ["menu:side"]);
  };

  await seedMenuRows();
  expect(await createMenu("footer")).toEqual({ name: "footer" });
  expect(await savedPaths()).toEqual(["/c"]);

  await seedMenuRows();
  expect(await saveMenu("footer", [])).toEqual({ ok: true });
  expect(await savedPaths()).toEqual(["/c"]);

  await seedMenuRows();
  expect(await deleteMenu("footer")).toEqual({ ok: true });
  expect(await savedPaths()).toEqual(["/c"]);
});

test("getPagesByPageType records a page list tag for each page type it reads", async () => {
  const cdnTags = new Set<string>();

  await runWithRequest({ requestId: "r", data: {}, cdnTags }, () => getPagesByPageType(["page", "post"]));

  expect([...cdnTags].sort()).toEqual(["pageList:page", "pageList:post"]);
});

test("getPagesForTerm and getPagesForTaxonomy record a page list tag for the page types they read", async () => {
  const id = await termId();
  const cdnTags = new Set<string>();

  await runWithRequest({ requestId: "r", data: {}, cdnTags }, async () => {
    await getPagesForTerm(id);
    await getPagesForTaxonomy("category");
  });

  expect([...cdnTags]).toEqual(["pageList:page"]);
});

async function seedListRows() {
  await testDb.delete(routeCdnTags);
  await seedRow("/home", ["pageList:page"]);
  await seedRow("/blog", ["pageList:post"]);
}

test("publishing a page deletes the rows that list its page type and keeps other lists", async () => {
  await seedListRows();

  await publishedPage("About", "about");

  expect(await savedPaths()).toEqual(["/blog"]);
});

test("changing or trashing a published page deletes the rows that list its page type", async () => {
  const about = await publishedPage("About", "about");

  await seedListRows();
  await savePage({ id: about.id, content: [], title: "About us", slug: "about", status: "published" });
  expect(await savedPaths()).toEqual(["/blog"]);

  await seedListRows();
  await trashPages([about.id]);
  expect(await savedPaths()).toEqual(["/blog"]);
});

test("unpublishing a page deletes the rows that list its page type", async () => {
  const about = await publishedPage("About", "about");
  await seedListRows();

  await savePage({ id: about.id, content: [], title: "About", slug: "about", status: "draft" });

  expect(await savedPaths()).toEqual(["/blog"]);
});

test("a change of a page that is not published before or after deletes no list row", async () => {
  const draft = await savePage({ content: [], title: "Soon", slug: "soon", status: "draft" });
  if (!draft.ok) throw new Error(draft.error);
  await seedListRows();

  await savePage({ id: draft.page.id, content: [], title: "Soon!", slug: "soon", status: "draft" });
  await trashPages([draft.page.id]);

  expect(await savedPaths()).toEqual(["/blog", "/home"]);
});

async function seedTermRows() {
  await testDb.delete(routeCdnTags);
  await seedRow("/category", ["archiveLayout:category"]);
  await seedRow("/category/news", ["archiveLayout:category"]);
  await seedRow("/category/news/my-post", ["layout:page"]);
  await seedRow("/category/news-two", ["layout:page"]);
  await seedRow("/about", ["layout:page"]);
}

async function termId(): Promise<number> {
  const result = await createTerm({ name: "category" }, { title: "News", slug: "", parentId: null });
  if ("error" in result) throw new Error(result.error);
  return result.id;
}

test("a term update deletes the archives of its taxonomy and the pages under its url", async () => {
  const id = await termId();
  await seedTermRows();

  const saved = await updateTermAction("category", id, { title: "Headlines", slug: "headlines", parentId: null });
  expect(saved).toEqual({ ok: true, id });

  expect(await savedPaths()).toEqual(["/about", "/category/news-two"]);
});

test("a term delete deletes the archives of its taxonomy and the pages under its url", async () => {
  const id = await termId();
  await seedTermRows();

  expect(await deleteTermAction("category", id, true)).toEqual({ ok: true, id });

  expect(await savedPaths()).toEqual(["/about", "/category/news-two"]);
});

test("a term create deletes the archives of its taxonomy only", async () => {
  await seedTermRows();

  await createTermAction("category", { title: "Sport", slug: "", parentId: null });

  expect(await savedPaths()).toEqual(["/about", "/category/news-two", "/category/news/my-post"]);
});

test("a special page assignment deletes the rows of the old and the new page", async () => {
  const welcome = await publishedPage("Welcome", "welcome");
  const about = await publishedPage("About", "about");
  await pageContentTransaction((tx) => setSpecialType(welcome.id, "home", tx));
  for (const path of ["/", "/welcome", "/about", "/contact"]) await seedRow(path);

  const form = new FormData();
  form.set("home", String(about.id));
  expect(await saveSpecialPages({}, form)).toEqual({ message: "Saved." });

  expect(await savedPaths()).toEqual(["/contact"]);
});

async function expectEmptyAfter(action: () => Promise<unknown>) {
  await seedRow("/a");
  await seedRow("/b", ["menu:main"]);

  await action();

  expect(await savedPaths()).toEqual([]);
}

test.each([
  ["plugin activate", () => plugins.activate("blog")],
  ["plugin deactivate", () => plugins.deactivate("blog")],
  ["plugin reload", () => plugins.reloadPlugin("blog")],
  ["plugin delete", () => plugins.deletePlugin("blog")],
  ["theme activate", () => themes.activate("t")],
  ["theme reload", () => themes.reload("t")],
  ["theme delete", () => themes.deleteTheme("t")],
])("a %s clears every row", async (_name, action) => {
  await expectEmptyAfter(action);
});

test.each([
  ["theme variables", () => saveThemeVariables({}, new FormData())],
  ["site options", () => saveBasicOptions({}, new FormData())],
  ["SEO options", () => saveSeoOptions({}, new FormData())],
])("a save of the %s clears every row", async (_name, action) => {
  await expectEmptyAfter(action);
});

test.each([
  ["theme variables", () => saveThemeVariables({}, new FormData())],
  ["site options", () => saveBasicOptions({}, new FormData())],
  ["SEO options", () => saveSeoOptions({}, new FormData())],
])("a save of the %s queues the page tag", async (_name, action) => {
  await action();

  expect(await queuedPurges()).toEqual(["page"]);
});

test("purge everything empties the table and queues purge_everything", async () => {
  await seedRow("/a");
  await seedRow("/b");

  const result = await purgeCdnEverything();

  expect(result).toEqual({ queuedWithinSeconds: 22 });
  expect(await savedPaths()).toEqual([]);
  expect(await queuedPurges()).toEqual(["purge_everything"]);
});

test("purge everything refuses a user who cannot manage options", async () => {
  await seedRow("/a");
  canManageOptions = false;

  expect(await purgeCdnEverything()).toEqual({ error: "Not allowed." });

  expect(await savedPaths()).toEqual(["/a"]);
  expect(await queuedPurges()).toEqual([]);
});

test("purge everything refuses while the CDN purge is off", async () => {
  await seedRow("/a");
  delete process.env.CLOUDFLARE_CACHE_PURGE_TOKEN;

  const result = await purgeCdnEverything();

  expect(result).toEqual({ error: expect.stringContaining("CLOUDFLARE_CACHE_PURGE_TOKEN") });
  expect(await savedPaths()).toEqual(["/a"]);
  expect(await queuedPurges()).toEqual([]);
});

test("a special page on a static route records its tags for that route", async () => {
  const welcome = await publishedPage("Welcome", "welcome");
  await pageContentTransaction((tx) => setSpecialType(welcome.id, "home", tx));

  let element: any = await renderSpecialPage("home", {});
  while (typeof element?.type === "function") element = await element.type(element.props);
  await Promise.all(afterCallbacks.splice(0).map((callback) => callback()));

  expect(await tagsAt("/")).toEqual(["layout:page", "pageType:page"]);
});
