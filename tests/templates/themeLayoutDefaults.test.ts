import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CanvasNode } from "NextPress/documents/tree";
import { declareLayout, undeclareTemplates } from "../helpers/templateDeclarations";
import { testAddon } from "../helpers/testAddon";
import { ids, node } from "../helpers/templateNodes";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { addonKey } from "NextPress/addons/types";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { CORE_LAYOUT_DEFAULT } from "NextPress/page-types/corePageTypes";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";

const storedLayout = vi.fn<(pageType: string) => Promise<{ content: CanvasNode[] } | undefined>>();
const findStoredLayouts = vi.fn(async (pageTypes: string[]) => {
  const found = [];
  for (const pageType of pageTypes) {
    const stored = await storedLayout(pageType);
    if (stored) found.push({ target: pageType, ...stored });
  }
  return found;
});
vi.mock("NextPress/db/queries/templates", () => ({ findStoredLayouts }));

const { loadLayout, layoutDefault, layoutBaseline } = await import("NextPress/templates/loadTemplates");

let dir: string;

function file(name: string, tree: unknown): string {
  const target = path.join(dir, name);
  writeFileSync(target, JSON.stringify(tree));
  return target;
}

function registerTheme(layoutDefaults: { pageType: string; content: string }[]) {
  nextpressRegistries.theme.register(testAddon("nine", { layoutDefaults }, { type: "theme", dir }));
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-theme-layout-"));
  storedLayout.mockReset();
  storedLayout.mockResolvedValue(undefined);
  undeclareTemplates("core");
  undeclareTemplates("blog");
  declareLayout("core", CORE_PAGE_TYPE, { contentPath: CORE_LAYOUT_DEFAULT });
});

afterEach(() => {
  nextpressRegistries.theme.unregisterAddon(addonKey("theme", "nine"));
  rmSync(dir, { recursive: true, force: true });
});

test("a theme default beats the plugin default of the type", async () => {
  declareLayout("blog", "post", { contentPath: file("plugin.json", [node("blog:plugin")]) });
  registerTheme([{ pageType: "post", content: file("theme.json", [node("theme")]) }]);

  expect(ids((await loadLayout("post")).content)).toEqual(["nine:theme"]);
});

test("a stored layout beats the theme default", async () => {
  declareLayout("blog", "post", {});
  registerTheme([{ pageType: "post", content: file("theme.json", [node("theme")]) }]);
  storedLayout.mockResolvedValue({ content: [node("core:container")] });

  expect(ids((await loadLayout("post")).content)).toEqual(["core:container"]);
});

test("the theme default for core reaches a type with no default of its own", async () => {
  declareLayout("blog", "post", {});
  registerTheme([{ pageType: CORE_PAGE_TYPE, content: file("core.json", [node("themecore")]) }]);

  expect(ids((await loadLayout("post")).content)).toEqual(["nine:themecore"]);
});

test("the plugin default of the type beats the theme default for core", async () => {
  declareLayout("blog", "post", { contentPath: file("plugin.json", [node("own")]) });
  registerTheme([{ pageType: CORE_PAGE_TYPE, content: file("core.json", [node("themecore")]) }]);

  expect(ids((await loadLayout("post")).content)).toEqual(["blog:own"]);
});

test("a stored core layout beats the theme default for core", async () => {
  declareLayout("blog", "post", {});
  registerTheme([{ pageType: CORE_PAGE_TYPE, content: file("core.json", [node("themecore")]) }]);
  storedLayout.mockImplementation(async (pageType) =>
    pageType === CORE_PAGE_TYPE ? { content: [node("core:container")] } : undefined
  );

  expect(ids((await loadLayout("post")).content)).toEqual(["core:container"]);
});

test("a theme default for a type nothing registers applies after the type registers", async () => {
  registerTheme([{ pageType: "post", content: file("theme.json", [node("theme")]) }]);
  expect(ids((await loadLayout("post")).content)).toEqual(["core:header", "core:pagecontent", "core:footer"]);

  declareLayout("blog", "post", {});

  expect(ids((await loadLayout("post")).content)).toEqual(["nine:theme"]);
});

test("a theme default's styles are compiled into the template options", async () => {
  const key = "core:container-0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
  declareLayout("blog", "post", {});
  nextpressRegistries.theme.register(
    testAddon(
      "nine",
      {
        layoutDefaults: [
          {
            pageType: "post",
            content: file("styled.json", [{ ...node("core:container"), key }]),
            styles: file("styled.styles.json", {
              viewports: { desktop: { [key]: { padding: { value: { default: { top: 10 } } } } } },
            }),
          },
        ],
      },
      { type: "theme", dir }
    )
  );

  const loaded = await loadLayout("post");

  expect(loaded.templateOptions.templateStylesheetContent).toBe(`.${nodeClass(loaded.content[0].key)}{padding-top:10px}`);
});

test("the default and the baseline hold the theme default", async () => {
  declareLayout("blog", "post", { contentPath: file("plugin.json", [node("own")]) });
  registerTheme([{ pageType: "post", content: file("theme.json", [node("theme")]) }]);

  expect(ids((await layoutDefault("post")).content)).toEqual(["nine:theme"]);
  expect(ids((await layoutBaseline("post")).content)).toEqual(["nine:theme"]);
});

test("a theme switch replaces the defaults, and a stored layout survives it", async () => {
  declareLayout("blog", "post", {});
  storedLayout.mockImplementation(async (pageType) =>
    pageType === "post" ? { content: [node("core:container")] } : undefined
  );
  registerTheme([{ pageType: "post", content: file("old.json", [node("old")]) }]);
  registerTheme([{ pageType: "post", content: file("new.json", [node("new")]) }]);
  expect(ids((await loadLayout("post")).content)).toEqual(["core:container"]);

  storedLayout.mockResolvedValue(undefined);
  expect(ids((await loadLayout("post")).content)).toEqual(["nine:new"]);
});

test("a failed switch unwinds to the old theme's defaults", async () => {
  declareLayout("blog", "post", {});
  const theme = (name: string) =>
    testAddon(name, { layoutDefaults: [{ pageType: "post", content: file(`${name}.json`, [node("x")]) }] }, { type: "theme", dir });
  nextpressRegistries.theme.register(theme("old"));
  nextpressRegistries.theme.register(theme("new"));
  expect(ids((await loadLayout("post")).content)).toEqual(["new:x"]);

  nextpressRegistries.theme.unregisterAddon(addonKey("theme", "new"));
  nextpressRegistries.theme.register(theme("old"));

  expect(ids((await loadLayout("post")).content)).toEqual(["old:x"]);
  nextpressRegistries.theme.unregisterAddon(addonKey("theme", "old"));
});

test("a default for a type nothing registers logs no warning", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  registerTheme([{ pageType: "ghost", content: file("ghost.json", [node("theme")]) }]);

  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test("a theme manifest that lists a page type twice is refused", () => {
  const entry = { pageType: "post", content: "a.json" };
  const addon = testAddon("nine", { layoutDefaults: [entry, entry] }, { type: "theme", dir });

  expect(nextpressRegistries.theme.findConflicts(addon)).toEqual(['layout default for "post" is declared twice']);
});
