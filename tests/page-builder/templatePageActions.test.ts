import { beforeEach, expect, test, vi } from "vitest";
import type { PageVisibility } from "NextPress/db/queries/pages";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { declareLayout, undeclareTemplates } from "../helpers/templateDeclarations";
import { testAddon } from "../helpers/testAddon";

// The guards, the database and the layout load are stood in for. The page type
// registry is real, so the types come from what is declared.
const guards = vi.hoisted(() => ({
  templates: true,
  // The visibility by page type; a type that is absent cannot be listed.
  listable: {} as Record<string, PageVisibility>,
}));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserManageTemplates: async () => guards.templates }));
vi.mock("NextPress/guards/pageGuards", () => ({
  canCurrentUserListPageType: async (pageType: string) =>
    guards.listable[pageType] && { visibility: guards.listable[pageType] },
}));

const queries = vi.hoisted(() => ({ listPagesPaged: vi.fn(), findPageById: vi.fn(), isPageListed: vi.fn() }));
vi.mock("NextPress/db/queries/pages", () => queries);

// A type in this set has a layout of its own; the others fall back to the core layout.
const ownLayout = vi.hoisted(() => new Set<string>());
vi.mock("NextPress/templates/loadTemplates", () => ({
  loadLayout: async (pageType: string) => ({
    content: [],
    templateName: ownLayout.has(pageType) ? pageType : "page",
  }),
}));

vi.mock("NextPress/db/client", () => ({ db: {} }));
vi.mock("NextPress/authentication/currentUser", () => ({ currentUser: async () => undefined }));

const { searchTemplatePages, loadTemplatePage } = await import("NextPress/page-builder/templateActions");

const VIEWER = {} satisfies PageVisibility;

function scopesOfLastQuery() {
  return queries.listPagesPaged.mock.calls.at(-1)![0].scopes.map((scope: { pageType: string }) => scope.pageType);
}

beforeEach(() => {
  guards.templates = true;
  guards.listable = { page: VIEWER, post: VIEWER, note: VIEWER, press: VIEWER };
  ownLayout.clear();
  ownLayout.add("post");
  ownLayout.add("page");
  queries.listPagesPaged.mockReset();
  queries.listPagesPaged.mockResolvedValue({ entries: [], total: 0 });
  queries.findPageById.mockReset();
  queries.isPageListed.mockReset();
  queries.isPageListed.mockResolvedValue(true);
  nextpressRegistries.specialPages.unregisterAddon("plugin:sp");
  nextpressRegistries.specialPages.register(testAddon("sp", { specialPages: [{ name: "404", label: "Not found" }] }));
  undeclareTemplates("core");
  undeclareTemplates("blog");
  declareLayout("core", CORE_PAGE_TYPE, {});
  nextpressRegistries.pageTypes.register(
    testAddon("blog", { pageTypes: ["post", "note", "press"].map((name) => ({ name, layout: {} })) })
  );
});

test("the layout of a type lists the pages of that type", async () => {
  await searchTemplatePages("layout", "post", "", 1);

  expect(scopesOfLastQuery()).toEqual(["post"]);
});

test("the page template of a type lists the pages of that type", async () => {
  await searchTemplatePages("page", "note", "", 1);

  expect(scopesOfLastQuery()).toEqual(["note"]);
});

test("the core layout lists the core type and every type that falls back to it", async () => {
  await searchTemplatePages("layout", CORE_PAGE_TYPE, "", 1);

  expect(scopesOfLastQuery().sort()).toEqual(["note", "page", "press"]);
});

test("a type that the caller cannot list is left out", async () => {
  delete guards.listable.note;

  await searchTemplatePages("layout", CORE_PAGE_TYPE, "", 1);

  expect(scopesOfLastQuery().sort()).toEqual(["page", "press"]);
});

test("each type is listed under its own visibility", async () => {
  const own = { authorId: "me" };
  guards.listable.press = own;

  await searchTemplatePages("layout", CORE_PAGE_TYPE, "", 1);

  const scopes = queries.listPagesPaged.mock.calls.at(-1)![0].scopes;
  expect(scopes).toContainEqual({ pageType: "press", visibility: own });
  expect(scopes).toContainEqual({ pageType: "page", visibility: VIEWER });
});

test("the search returns one list page of pages with the total", async () => {
  queries.listPagesPaged.mockResolvedValue({
    entries: [{ id: 4, title: "Hello", slug: "hello", status: "draft", pageType: "post", updatedAt: new Date(0), authorName: null, authorEmail: null }],
    total: 41,
  });

  const found = await searchTemplatePages("layout", "post", "hel", 3);

  expect(found).toEqual({ pages: [{ id: 4, title: "Hello", pageType: "post", status: "draft" }], total: 41 });
  expect(queries.listPagesPaged).toHaveBeenCalledWith(expect.objectContaining({ search: "hel", page: 3 }));
});

test("the search lists nothing when the caller can list none of the types", async () => {
  guards.listable = {};

  expect(await searchTemplatePages("layout", "post", "", 1)).toEqual({ pages: [], total: 0 });
});

test("the search throws without ManageTemplates", async () => {
  guards.templates = false;

  await expect(searchTemplatePages("layout", "post", "", 1)).rejects.toThrow("not authorised");
  expect(queries.listPagesPaged).not.toHaveBeenCalled();
});

const STORED = {
  id: 4,
  title: "Hello",
  slug: "hello",
  authorId: "me",
  pageType: "post",
  status: "draft",
  createdAt: new Date(5),
  meta: { "core:noIndex": true },
  content: [],
};

test("the page load returns the simulated page part", async () => {
  queries.findPageById.mockResolvedValue({ ...STORED, specialType: "404" });

  expect(await loadTemplatePage(4)).toEqual({
    id: 4,
    title: "Hello",
    slug: "hello",
    authorId: "me",
    pageType: "post",
    status: "draft",
    createdAt: new Date(5),
    meta: { "core:noIndex": true },
    specialType: "404",
  });
});

test("the page load leaves specialType out when its special type is not registered", async () => {
  nextpressRegistries.specialPages.unregisterAddon("plugin:sp");
  queries.findPageById.mockResolvedValue({ ...STORED, specialType: "404" });

  expect(await loadTemplatePage(4)).not.toHaveProperty("specialType");
});

test("the page load leaves specialType out when the page holds none", async () => {
  queries.findPageById.mockResolvedValue(STORED);

  expect(await loadTemplatePage(4)).not.toHaveProperty("specialType");
});

test("the page load refuses a page whose type the caller cannot list", async () => {
  queries.findPageById.mockResolvedValue(STORED);
  delete guards.listable.post;

  expect(await loadTemplatePage(4)).toBeUndefined();
});

// The visibility rules themselves are the list query's, tested against the database.
test("the page load refuses a page that the caller's pages list does not show", async () => {
  queries.findPageById.mockResolvedValue(STORED);
  queries.isPageListed.mockResolvedValue(false);
  guards.listable.post = { authorId: "me" };

  expect(await loadTemplatePage(4)).toBeUndefined();
  expect(queries.isPageListed).toHaveBeenCalledWith(4, { authorId: "me" });
});

test("the page load refuses a page that does not exist", async () => {
  queries.findPageById.mockResolvedValue(undefined);

  expect(await loadTemplatePage(99)).toBeUndefined();
});

test("the page load throws without ManageTemplates", async () => {
  guards.templates = false;

  await expect(loadTemplatePage(4)).rejects.toThrow("not authorised");
});
