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

const clearStoredTemplate = vi.fn(async () => undefined);
const saveTemplateContent = vi.fn(async () => undefined);
vi.mock("NextPress/db/queries/templates", () => ({
  clearStoredTemplate,
  saveTemplateContent,
  findStoredTemplate: async () => undefined,
  findStoredLayouts: async () => [],
  findStoredArchiveLayouts: async () => [],
}));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserManageTemplates: async () => true }));
vi.mock("NextPress/authorization/roles", () => ({ getCurrentUserRole: async () => "administrator" }));
vi.mock("NextPress/media/storage", () => ({ putObject: vi.fn() }));
vi.mock("NextPress/page-builder/pageStylesheet", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  deleteStoredStylesheet: async () => undefined,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("NextPress/cdn/cdnTags", () => ({ purgeCdnTag: vi.fn() }));
vi.mock("NextPress/page-content/pageContentNotify", () => ({
  pageContentTransaction: (write: (tx: object) => Promise<unknown>) => write({}),
}));
vi.mock("NextPress/db/queries/pages", () => ({}));
vi.mock("NextPress/db/queries/terms", () => ({}));
vi.mock("NextPress/guards/pageGuards", () => ({}));
vi.mock("NextPress/special-pages/specialPageProtection", () => ({}));

const { saveLayout, saveArchiveLayout } = await import("NextPress/page-builder/templateActions");
const { layoutDefault } = await import("NextPress/templates/loadTemplates");
const { archiveDefault } = await import("NextPress/templates/loadArchiveLayout");

const tree = [{ key: "k", elementId: "theme", props: {}, settings: {}, children: [] }];

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-theme-save-"));
  clearStoredTemplate.mockClear();
  saveTemplateContent.mockClear();
  undeclareTemplates("core");
  undeclareTemplates("blog");
  declareLayout("core", CORE_PAGE_TYPE, { contentPath: CORE_LAYOUT_DEFAULT });
  declareLayout("blog", "post", {});

  const content = path.join(dir, "post.json");
  writeFileSync(content, JSON.stringify(tree));
  nextpressRegistries.theme.register(
    testAddon("nine", { layoutDefaults: [{ pageType: "post", content }] }, { type: "theme", dir })
  );
});

afterEach(() => {
  nextpressRegistries.theme.unregisterAddon(addonKey("theme", "nine"));
  rmSync(dir, { recursive: true, force: true });
});

test("saving the theme default clears the stored layout", async () => {
  const { content, styleSettings } = await layoutDefault("post");

  expect(await saveLayout({ pageType: "post", content, styleSettings })).toEqual({ ok: true });

  expect(clearStoredTemplate).toHaveBeenCalledWith("post", "layout", {});
  expect(saveTemplateContent).not.toHaveBeenCalled();
});

test("saving the theme archive default clears the stored archive layout", async () => {
  nextpressRegistries.taxonomies.register(
    testAddon("tax", {
      taxonomies: [{ name: "category", slug: "category", pageTypes: [], routable: true, capabilities: TAXONOMY_CAPABILITIES }],
    })
  );
  const content = path.join(dir, "category.json");
  writeFileSync(content, JSON.stringify(tree));
  nextpressRegistries.theme.register(
    testAddon("nine", { archiveLayoutDefaults: [{ taxonomy: "category", content }] }, { type: "theme", dir })
  );

  const saved = await archiveDefault("category");
  const result = await saveArchiveLayout({ pageType: "category", ...saved });

  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  expect(result).toEqual({ ok: true });
  expect(clearStoredTemplate).toHaveBeenCalledWith("category", "archive", {});
});

test("saving a changed layout stores it", async () => {
  const { content, styleSettings } = await layoutDefault("post");
  const changed = [{ ...content[0], settings: { name: "changed" } }];

  expect(await saveLayout({ pageType: "post", content: changed, styleSettings })).toEqual({ ok: true });

  expect(saveTemplateContent).toHaveBeenCalled();
  expect(clearStoredTemplate).not.toHaveBeenCalled();
});
