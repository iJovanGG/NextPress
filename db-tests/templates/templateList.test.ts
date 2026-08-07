import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { closeTestDb, truncateAll } from "../client";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_ARCHIVE_LAYOUT_DEFAULT } from "NextPress/page-types/corePageTypes";
import { CORE_ARCHIVE } from "NextPress/registries/types/templates";
import { CORE_DIR, registerCorePageTypes, testAddon } from "../../tests/helpers/testAddon";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { saveTemplateContent } = await import("NextPress/db/queries/templates");
const { listTemplates, toTemplateTableRows } = await import("NextPress/templates/templateList");

beforeEach(async () => {
  await truncateAll();
  nextpressRegistries.pageTypes.unregisterAddon("core");
  nextpressRegistries.pageTypes.unregisterAddon("plugin:blog");
  nextpressRegistries.pageTypes.unregisterAddon("plugin:shop");
  nextpressRegistries.taxonomies.unregisterAddon(CORE_KEY);
  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  registerCorePageTypes();
  nextpressRegistries.pageTypes.register(
    testAddon("blog", { pageTypes: [{ name: "blogPost", label: "Blog Post", slug: "post" }] })
  );
});

afterAll(closeTestDb);

test("every registered page type lists one layout row, labelled by its type", async () => {
  const rows = toTemplateTableRows(await listTemplates());

  expect(rows.map((row) => [row.pageType, row.type, row.label, row.source])).toEqual([
    ["blogPost", "layout", "Blog Post · Layout", "blog"],
    ["page", "layout", "Page · Layout", "core"],
  ]);
});

test("a stored row of a page type that nothing registers is not listed", async () => {
  await saveTemplateContent("ghost", "layout", "gone", []);

  const rows = await listTemplates();

  expect(rows.map((row) => row.pageType)).toEqual(["blogPost", "page"]);
});

test("a table row holds only the template's identity, label, source and state", async () => {
  const rows = toTemplateTableRows(await listTemplates());

  expect(rows.find((row) => row.pageType === "page")).toEqual({
    pageType: "page",
    type: "layout",
    label: "Page · Layout",
    source: "core",
    altered: false,
    usesPageLayout: false,
    usesCoreArchive: false,
  });
});

test("the list filters by source", async () => {
  const rows = await listTemplates("blog");

  expect(rows.map((row) => row.pageType)).toEqual(["blogPost"]);
});

test("a page template appears only for a type that declares one", async () => {
  nextpressRegistries.pageTypes.register(
    testAddon("shop", { pageTypes: [{ name: "product", label: "Product", slug: "product", pageTemplate: {} }] })
  );

  const rows = toTemplateTableRows(await listTemplates());

  expect(rows.filter((row) => row.type === "page").map((row) => [row.pageType, row.label])).toEqual([
    ["product", "Product · Page"],
  ]);
});

test("a row that stores content is altered", async () => {
  await saveTemplateContent("blogPost", "layout", "blog", [
    { key: "k", elementId: "core:container", props: {}, settings: {}, children: [] },
  ]);

  const rows = toTemplateTableRows(await listTemplates());

  expect(rows.find((row) => row.pageType === "blogPost")).toMatchObject({ altered: true, usesPageLayout: false });
});

test("a row that stores only style settings is altered", async () => {
  await saveTemplateContent("blogPost", "layout", "blog", [], {
    viewports: { desktop: { k: { padding: { value: { default: { top: 4 } } } } } },
  });

  const rows = toTemplateTableRows(await listTemplates());

  expect(rows.find((row) => row.pageType === "blogPost")?.altered).toBe(true);
});

test("a layout with no stored changes and no default uses the page layout", async () => {
  const rows = toTemplateTableRows(await listTemplates());

  expect(rows.find((row) => row.pageType === "blogPost")).toMatchObject({ altered: false, usesPageLayout: true });
  expect(rows.find((row) => row.pageType === "page")).toMatchObject({ altered: false, usesPageLayout: false });
});

test("a stored layout no longer uses the page layout", async () => {
  await saveTemplateContent("blogPost", "layout", "blog", [
    { key: "k", elementId: "core:container", props: {}, settings: {}, children: [] },
  ]);

  const rows = toTemplateTableRows(await listTemplates());

  expect(rows.find((row) => row.pageType === "blogPost")?.usesPageLayout).toBe(false);
});

test("a layout with a declared default does not use the page layout", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "np-shop-"));
  writeFileSync(path.join(dir, "layout.json"), JSON.stringify([{ key: "a", elementId: "container", props: {}, settings: {}, children: [] }]));
  nextpressRegistries.pageTypes.register(
    testAddon("shop", { pageTypes: [{ name: "product", slug: "product", layout: { content: "layout.json" } }] }, { dir })
  );
  rmSync(dir, { recursive: true, force: true });

  const rows = toTemplateTableRows(await listTemplates());

  expect(rows.find((row) => row.pageType === "product")?.usesPageLayout).toBe(false);
});

const capabilities = { manage: "manage_terms", edit: "manage_terms", delete: "manage_terms", assign: "manage_terms" };

function registerArchives(taxonomies: { name: string; label: string; routable: boolean }[]) {
  nextpressRegistries.taxonomies.unregisterAddon(CORE_KEY);
  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  nextpressRegistries.taxonomies.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, coreArchiveLayout: { content: CORE_ARCHIVE_LAYOUT_DEFAULT } },
  });
  nextpressRegistries.taxonomies.register(
    testAddon("tax", {
      taxonomies: taxonomies.map((taxonomy) => ({ ...taxonomy, slug: taxonomy.name, pageTypes: [], capabilities })),
    })
  );
}

const archiveRows = async () =>
  toTemplateTableRows(await listTemplates()).filter((row) => row.type === "archive");

test("the core archive and each routable taxonomy list one archive entry", async () => {
  registerArchives([
    { name: "category", label: "Category", routable: true },
    { name: "tag", label: "Tag", routable: false },
  ]);

  const rows = await archiveRows();

  expect(rows.map((row) => [row.pageType, row.label, row.source])).toEqual([
    ["*", "Archive", "core"],
    ["category", "Category · Archive", "tax"],
  ]);
});

test("a taxonomy archive with no content and no default uses the core archive; the core archive does not", async () => {
  registerArchives([{ name: "category", label: "Category", routable: true }]);

  const rows = await archiveRows();

  expect(rows.find((row) => row.pageType === "category")).toMatchObject({ altered: false, usesCoreArchive: true });
  expect(rows.find((row) => row.pageType === CORE_ARCHIVE)).toMatchObject({ altered: false, usesCoreArchive: false });
});

test("a stored archive layout no longer uses the core archive and is altered", async () => {
  registerArchives([{ name: "category", label: "Category", routable: true }]);
  await saveTemplateContent("category", "archive", "tax", [
    { key: "k", elementId: "core:container", props: {}, settings: {}, children: [] },
  ]);

  const rows = await archiveRows();

  expect(rows.find((row) => row.pageType === "category")).toMatchObject({ altered: true, usesCoreArchive: false });
});
