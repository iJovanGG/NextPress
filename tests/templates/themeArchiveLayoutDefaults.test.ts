import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CanvasNode } from "NextPress/documents/tree";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { CORE_ARCHIVE } from "NextPress/registries/types/templates";
import { CORE_ARCHIVE_LAYOUT_DEFAULT, CORE_ARCHIVE_LAYOUT_STYLES_DEFAULT } from "NextPress/page-types/corePageTypes";
import { CORE_KEY, addonKey } from "NextPress/addons/types";
import { CORE_DIR, testAddon } from "../helpers/testAddon";
import { TAXONOMY_CAPABILITIES, ids, node } from "../helpers/templateNodes";

const storedArchive = vi.fn<(name: string) => Promise<{ content: CanvasNode[] } | undefined>>();
const findStoredArchiveLayouts = vi.fn(async (names: string[]) => {
  const found = [];
  for (const name of names) {
    const stored = await storedArchive(name);
    if (stored) found.push({ target: name, ...stored });
  }
  return found;
});
vi.mock("NextPress/db/queries/templates", () => ({ findStoredArchiveLayouts }));

const { loadArchiveLayout, archiveDefault, archiveBaseline } = await import("NextPress/templates/loadArchiveLayout");

let dir: string;

function file(name: string, value: unknown): string {
  const target = path.join(dir, name);
  writeFileSync(target, JSON.stringify(value));
  return target;
}

function declareCoreArchive(): void {
  nextpressRegistries.taxonomies.unregisterAddon(CORE_KEY);
  nextpressRegistries.taxonomies.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: {
      name: CORE_KEY,
      coreArchiveLayout: { content: CORE_ARCHIVE_LAYOUT_DEFAULT, styles: CORE_ARCHIVE_LAYOUT_STYLES_DEFAULT },
    },
  });
}

function declareTaxonomy(archiveLayout?: { content: string }): void {
  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  nextpressRegistries.taxonomies.register(
    testAddon("tax", {
      taxonomies: [{ name: "category", slug: "category", pageTypes: [], routable: true, archiveLayout, capabilities: TAXONOMY_CAPABILITIES }],
    })
  );
}

function registerTheme(archiveLayoutDefaults: { taxonomy: string; content: string }[]) {
  nextpressRegistries.theme.register(testAddon("nine", { archiveLayoutDefaults }, { type: "theme", dir }));
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-theme-archive-"));
  storedArchive.mockReset();
  storedArchive.mockResolvedValue(undefined);
  nextpressRegistries.taxonomies.unregisterAddon("plugin:tax");
  declareCoreArchive();
});

afterEach(() => {
  nextpressRegistries.theme.unregisterAddon(addonKey("theme", "nine"));
  rmSync(dir, { recursive: true, force: true });
});

test("a theme default beats the plugin default of the taxonomy", async () => {
  declareTaxonomy({ content: file("plugin.json", [node("blog:plugin")]) });
  registerTheme([{ taxonomy: "category", content: file("theme.json", [node("theme")]) }]);

  expect(ids((await loadArchiveLayout("category")).content)).toEqual(["nine:theme"]);
});

test("a stored archive layout beats the theme default", async () => {
  declareTaxonomy();
  registerTheme([{ taxonomy: "category", content: file("theme.json", [node("theme")]) }]);
  storedArchive.mockResolvedValue({ content: [node("core:container")] });

  expect(ids((await loadArchiveLayout("category")).content)).toEqual(["core:container"]);
});

test("the theme default for the core archive reaches a taxonomy with no default of its own", async () => {
  declareTaxonomy();
  registerTheme([{ taxonomy: CORE_ARCHIVE, content: file("core.json", [node("themecore")]) }]);

  expect(ids((await loadArchiveLayout("category")).content)).toEqual(["nine:themecore"]);
});

test("the plugin default of the taxonomy beats the theme default for the core archive", async () => {
  declareTaxonomy({ content: file("plugin.json", [node("own")]) });
  registerTheme([{ taxonomy: CORE_ARCHIVE, content: file("core.json", [node("themecore")]) }]);

  expect(ids((await loadArchiveLayout("category")).content)).toEqual(["tax:own"]);
});

test("a stored core archive beats the theme default for the core archive", async () => {
  declareTaxonomy();
  registerTheme([{ taxonomy: CORE_ARCHIVE, content: file("core.json", [node("themecore")]) }]);
  storedArchive.mockImplementation(async (name) => (name === CORE_ARCHIVE ? { content: [node("core:container")] } : undefined));

  expect(ids((await loadArchiveLayout("category")).content)).toEqual(["core:container"]);
});

test("a theme default for a taxonomy nothing registers applies after the taxonomy registers", async () => {
  registerTheme([{ taxonomy: "category", content: file("theme.json", [node("theme")]) }]);
  expect((await loadArchiveLayout("category")).content[0].elementId).toBe("core:header");

  declareTaxonomy();

  expect(ids((await loadArchiveLayout("category")).content)).toEqual(["nine:theme"]);
});

test("the default and the baseline hold the theme default", async () => {
  declareTaxonomy({ content: file("plugin.json", [node("own")]) });
  registerTheme([{ taxonomy: "category", content: file("theme.json", [node("theme")]) }]);

  expect(ids((await archiveDefault("category")).content)).toEqual(["nine:theme"]);
  expect(ids((await archiveBaseline("category")).content)).toEqual(["nine:theme"]);
});

test("a theme manifest that lists a taxonomy twice is refused", () => {
  const entry = { taxonomy: "category", content: "a.json" };
  const addon = testAddon("nine", { archiveLayoutDefaults: [entry, entry] }, { type: "theme", dir });

  expect(nextpressRegistries.theme.findConflicts(addon)).toEqual(['archive layout default for "category" is declared twice']);
});

test("a plugin that registers after the theme still gets the theme default", async () => {
  registerTheme([{ taxonomy: "category", content: file("theme.json", [node("theme")]) }]);
  declareTaxonomy({ content: file("plugin.json", [node("own")]) });

  expect(ids((await loadArchiveLayout("category")).content)).toEqual(["nine:theme"]);
});
