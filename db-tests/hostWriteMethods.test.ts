import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "./client";

// The methods are called through the barrel, as an addon calls them, with a
// transaction the caller opened.
vi.mock("NextPress/db/client", async () => ({ db: (await import("./client")).testDb }));

const { registerNextpressMethods } = await import("NextPress/methods/nextpressMethods");
const exportsApi = await import("NextPress/exports");
const { pages } = await import("NextPress/db/schema/pages");
const { terms } = await import("NextPress/db/schema/terms");
const { pageTerms } = await import("NextPress/db/schema/pageTerms");
const { templates } = await import("NextPress/db/schema/templates");
const { addTaxonomyRoute, findCanonicalRoute } = await import("NextPress/db/queries/routes");
const { findTerm } = await import("NextPress/db/queries/terms");

const AUTHOR = "author";
const taxonomy = { name: "category" };

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
  await addTaxonomyRoute("category", "category", "Categories");
  registerNextpressMethods();
});
afterAll(closeTestDb);

function draft(slug: string) {
  return { slug, title: slug, content: {}, authorId: AUTHOR, pageType: "page", status: "draft" as const };
}

test("createPageDocument and uniqueSlug write a draft with a suffixed slug", async () => {
  await exportsApi.createPageDocument(draft("about"));

  const slug = await exportsApi.uniqueSlug("about", "page");
  const created = await exportsApi.createPageDocument(draft(slug));

  expect(slug).toBe("about-2");
  expect(created).toMatchObject({ slug: "about-2", status: "draft" });
});

test("createTerm gives the term its tree path and its route, as the terms screen does", async () => {
  const parent = await exportsApi.createTerm(taxonomy, { title: "News", slug: "", parentId: null });
  if ("error" in parent) throw new Error(parent.error);
  const child = await exportsApi.createTerm(taxonomy, { title: "Local", slug: "", parentId: parent.id });
  if ("error" in child) throw new Error(child.error);

  expect((await findTerm(child.id))?.treePath).toContain(String(parent.id));
  expect((await findCanonicalRoute("taxonomy:category", child.id))?.urlPath).toBe("category/news/local");
});

test("addPageTerms links a page to a term", async () => {
  const page = await exportsApi.createPageDocument(draft("linked"));
  const term = await exportsApi.createTerm(taxonomy, { title: "News", slug: "", parentId: null });
  if ("error" in term) throw new Error(term.error);

  await exportsApi.addPageTerms(page.id, [term.id]);

  expect(await testDb.select().from(pageTerms)).toEqual([
    expect.objectContaining({ pageId: page.id, termId: term.id }),
  ]);
});

test("saveTemplateContent stores a template and replaces the one of the same target", async () => {
  await exportsApi.saveTemplateContent("page", "layout", "core", []);
  await exportsApi.saveTemplateContent("page", "layout", "core", [], {}, { templateStylesheetPath: "template/a.css?v=1" });

  const stored = await testDb.select().from(templates);
  expect(stored).toHaveLength(1);
  expect(stored[0].templateOptions).toEqual({ templateStylesheetPath: "template/a.css?v=1" });
});

test("writes through four methods in one transaction all roll back together", async () => {
  await expect(
    testDb.transaction(async (tx) => {
      const page = await exportsApi.createPageDocument(draft("rolled"), tx);
      const term = await exportsApi.createTerm(taxonomy, { title: "Gone", slug: "", parentId: null }, tx);
      if ("error" in term) throw new Error(term.error);
      await exportsApi.addPageTerms(page.id, [term.id], tx);
      await exportsApi.saveTemplateContent("page", "layout", "core", [], {}, {}, tx);

      expect(await exportsApi.uniqueSlug("rolled", "page", undefined, tx)).toBe("rolled-2");
      throw new Error("stop");
    })
  ).rejects.toThrow("stop");

  expect(await testDb.select().from(pages).where(eq(pages.slug, "rolled"))).toEqual([]);
  expect(await testDb.select().from(terms)).toEqual([]);
  expect(await testDb.select().from(pageTerms)).toEqual([]);
  expect(await testDb.select().from(templates)).toEqual([]);
});
