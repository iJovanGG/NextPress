import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CanvasNode } from "NextPress/documents/tree";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_ARCHIVE } from "NextPress/registries/types/templates";
import { CORE_ARCHIVE_LAYOUT_DEFAULT, CORE_ARCHIVE_LAYOUT_STYLES_DEFAULT } from "NextPress/page-types/corePageTypes";
import { CORE_KEY } from "NextPress/addons/types";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";
import { CORE_DIR, testAddon } from "../helpers/testAddon";

type Stored = { content: CanvasNode[] };
const storedArchive = vi.fn<(name: string) => Promise<Stored | undefined>>();
const findStoredArchiveLayouts = vi.fn(async (names: string[]) => {
  const found = [];
  for (const name of names) {
    const stored = await storedArchive(name);
    if (stored) found.push({ target: name, ...stored });
  }
  return found;
});
vi.mock("NextPress/db/queries/templates", () => ({ findStoredArchiveLayouts }));

const { loadArchiveLayout } = await import("NextPress/templates/loadArchiveLayout");
const { layoutStylesheet } = await import("NextPress/templates/loadTemplates");

function node(elementId: string): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings: {}, children: [] };
}

function declareCoreArchive(content: string | undefined, styles?: string): void {
  nextpressRegistries.taxonomies.unregisterAddon(CORE_KEY);
  nextpressRegistries.taxonomies.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, coreArchiveLayout: { content, styles } },
  });
}

const capabilities = { manage: "manage_terms", edit: "manage_terms", delete: "manage_terms", assign: "manage_terms" };

let dir: string;

function declareTaxonomy(archiveLayout: { content?: string; styles?: string } | undefined, routable = true): void {
  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  nextpressRegistries.taxonomies.register(
    testAddon("tax", {
      taxonomies: [{ name: "category", slug: "category", pageTypes: [], routable, archiveLayout, capabilities }],
    })
  );
}

function defaultFile(name: string, value: unknown): string {
  const file = path.join(dir, name);
  writeFileSync(file, JSON.stringify(value));
  return file;
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-archive-"));
  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  storedArchive.mockReset();
  storedArchive.mockResolvedValue(undefined);
  declareCoreArchive(CORE_ARCHIVE_LAYOUT_DEFAULT, CORE_ARCHIVE_LAYOUT_STYLES_DEFAULT);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

test("a taxonomy with nothing stored renders the core declared default", async () => {
  const loaded = await loadArchiveLayout("category");

  expect(loaded.content.map((entry) => entry.elementId)).toEqual(["core:header", "core:container", "core:footer"]);
  expect(loaded.content[1].children.map((entry) => entry.elementId)).toEqual(["core:taxonomypages"]);
  expect(loaded.styleSettings.viewports?.desktop?.[loaded.content[1].key]?.flexDirection).toEqual({
    value: { default: "column" },
  });
  expect(loaded.templateName).toBe(CORE_ARCHIVE);
});

test("a stored core archive with content wins over its declared default", async () => {
  storedArchive.mockImplementation(async (name) =>
    name === CORE_ARCHIVE ? { content: [node("core:container")] } : undefined
  );

  expect((await loadArchiveLayout("category")).content).toEqual([node("core:container")]);
});

test("a stored core archive with no content falls to the declared default", async () => {
  storedArchive.mockResolvedValue({ content: [] });

  expect((await loadArchiveLayout("category")).content).toHaveLength(3);
});

test("with no stored archive and no default the tree is empty and has no template name", async () => {
  declareCoreArchive(undefined);

  const loaded = await loadArchiveLayout("category");

  expect(loaded.content).toEqual([]);
  expect(loaded).not.toHaveProperty("templateName");
});

test("one query reads the stored archive layouts of the taxonomy and of the core archive", async () => {
  await loadArchiveLayout("category");

  expect(findStoredArchiveLayouts).toHaveBeenCalledWith(["category", CORE_ARCHIVE]);
});

test("a stored archive layout of the taxonomy wins over every default", async () => {
  declareTaxonomy({ content: defaultFile("own.json", [node("tax:declared")]) });
  storedArchive.mockImplementation(async (name) =>
    name === "category" ? { content: [node("core:stored-own")] } : { content: [node("core:stored-core")] }
  );

  const loaded = await loadArchiveLayout("category");

  expect(loaded.content).toEqual([node("core:stored-own")]);
  expect(loaded.templateName).toBe("category");
});

test("a stored archive layout with no content falls to the taxonomy's declared default", async () => {
  declareTaxonomy({ content: defaultFile("own.json", [node("declared")]) });
  storedArchive.mockImplementation(async (name) => (name === "category" ? { content: [] } : undefined));

  const loaded = await loadArchiveLayout("category");

  expect(loaded.content.map((entry) => entry.elementId)).toEqual(["tax:declared"]);
  expect(loaded.templateName).toBe("category");
});

test("a taxonomy with a declared default and nothing stored renders it, before the stored core archive", async () => {
  declareTaxonomy({ content: defaultFile("own.json", [node("declared")]) });
  storedArchive.mockImplementation(async (name) =>
    name === CORE_ARCHIVE ? { content: [node("core:stored-core")] } : undefined
  );

  expect((await loadArchiveLayout("category")).content.map((entry) => entry.elementId)).toEqual(["tax:declared"]);
});

test("a taxonomy with no archive layout of its own renders the stored core archive", async () => {
  declareTaxonomy(undefined);
  storedArchive.mockImplementation(async (name) =>
    name === CORE_ARCHIVE ? { content: [node("core:stored-core")] } : undefined
  );

  const loaded = await loadArchiveLayout("category");

  expect(loaded.content).toEqual([node("core:stored-core")]);
  expect(loaded.templateName).toBe(CORE_ARCHIVE);
});

test("a non-routable taxonomy that declares an archive layout gets a warning and no entry", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

  declareTaxonomy({ content: defaultFile("own.json", [node("declared")]) }, false);

  expect(nextpressRegistries.taxonomies.archiveLayout("category")).toBeUndefined();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('taxonomy "category" declares an archive layout'));
  expect((await loadArchiveLayout("category")).templateName).toBe(CORE_ARCHIVE);
});

test("the compiled CSS of a declared default renders with the archive", async () => {
  const key = "core:container-0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
  declareTaxonomy({
    content: defaultFile("styled.json", [{ ...node("core:container"), key }]),
    styles: defaultFile("styled.styles.json", {
      viewports: { desktop: { [key]: { padding: { value: { default: { top: 10 } } } } } },
    }),
  });

  const loaded = await loadArchiveLayout("category");

  expect(layoutStylesheet(loaded)).toEqual({ content: `.${nodeClass(loaded.content[0].key)}{padding-top:10px}` });
});
