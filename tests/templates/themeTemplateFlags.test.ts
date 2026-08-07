import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { declareLayout, undeclareTemplates } from "../helpers/templateDeclarations";
import { testAddon } from "../helpers/testAddon";
import { TAXONOMY_CAPABILITIES } from "../helpers/templateNodes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { addonKey } from "NextPress/addons/types";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { CORE_LAYOUT_DEFAULT } from "NextPress/page-types/corePageTypes";

const listStoredTemplates = vi.fn(async (_names: string[]) => [] as unknown[]);
vi.mock("NextPress/db/queries/templates", () => ({ listStoredTemplates }));

const { findTemplate, findArchiveTemplate, listTemplates } = await import("NextPress/templates/templateList");

let dir: string;

function file(name: string, value: unknown): string {
  const target = path.join(dir, name);
  writeFileSync(target, JSON.stringify(value));
  return target;
}

const tree = [{ key: "k", elementId: "theme", props: {}, settings: {}, children: [] }];

function registerTheme(manifest: Parameters<typeof testAddon>[1]) {
  nextpressRegistries.theme.register(testAddon("nine", manifest, { type: "theme", dir }));
}

function declareTaxonomy(): void {
  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  nextpressRegistries.taxonomies.register(
    testAddon("tax", { taxonomies: [{ name: "category", slug: "category", pageTypes: [], routable: true, capabilities: TAXONOMY_CAPABILITIES }] })
  );
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-theme-flags-"));
  listStoredTemplates.mockReset();
  listStoredTemplates.mockResolvedValue([]);
  undeclareTemplates("core");
  undeclareTemplates("blog");
  declareLayout("core", CORE_PAGE_TYPE, { contentPath: CORE_LAYOUT_DEFAULT });
  declareLayout("blog", "post", {});
  declareTaxonomy();
});

afterEach(() => {
  nextpressRegistries.theme.unregisterAddon(addonKey("theme", "nine"));
  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  rmSync(dir, { recursive: true, force: true });
});

test("a type with no default uses the core layout", async () => {
  expect((await findTemplate("post", "layout"))?.usesPageLayout).toBe(true);
});

test("a theme default for the type turns off usesPageLayout and keeps the source", async () => {
  registerTheme({ layoutDefaults: [{ pageType: "post", content: file("post.json", tree) }] });

  const template = await findTemplate("post", "layout");

  expect(template?.usesPageLayout).toBe(false);
  expect(template?.source).toBe("blog");
});

test("a theme default for core does not turn off usesPageLayout of another type", async () => {
  registerTheme({ layoutDefaults: [{ pageType: CORE_PAGE_TYPE, content: file("core.json", tree) }] });

  expect((await findTemplate("post", "layout"))?.usesPageLayout).toBe(true);
});

test("a taxonomy with no default uses the core archive", async () => {
  expect((await findArchiveTemplate("category"))?.usesCoreArchive).toBe(true);
});

test("a theme default for the taxonomy turns off usesCoreArchive and keeps the source", async () => {
  registerTheme({ archiveLayoutDefaults: [{ taxonomy: "category", content: file("category.json", tree) }] });

  const template = await findArchiveTemplate("category");

  expect(template?.usesCoreArchive).toBe(false);
  expect(template?.source).toBe("tax");
});

test("a theme default for a target nothing registers is not listed", async () => {
  registerTheme({
    layoutDefaults: [{ pageType: "ghost", content: file("ghost.json", tree) }],
    archiveLayoutDefaults: [{ taxonomy: "ghost", content: file("ghost-archive.json", tree) }],
  });

  const names = (await listTemplates()).map((template) => template.pageType);

  expect(names).toContain("post");
  expect(names).toContain("category");
  expect(names).not.toContain("ghost");
});
