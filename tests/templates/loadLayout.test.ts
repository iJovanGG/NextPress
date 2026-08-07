import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CanvasNode } from "NextPress/documents/tree";
import { declareLayout, undeclareTemplates } from "../helpers/templateDeclarations";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { CORE_LAYOUT_DEFAULT } from "NextPress/page-types/corePageTypes";
import { nodeClass } from "NextPress/page-builder/element-settings/pageCss";

type Stored = { content: CanvasNode[]; templateOptions?: { templateStylesheetPath?: string } };
// The stored layout of one type; findStoredLayouts reads it for each type asked for.
const storedLayout = vi.fn<(pageType: string) => Promise<Stored | undefined>>();
const findStoredLayouts = vi.fn(async (pageTypes: string[]) => {
  const found = [];
  for (const pageType of pageTypes) {
    const stored = await storedLayout(pageType);
    if (stored) found.push({ target: pageType, ...stored });
  }
  return found;
});
vi.mock("NextPress/db/queries/templates", () => ({ findStoredLayouts }));

const { layoutStylesheet, loadLayout } = await import("NextPress/templates/loadTemplates");

function node(elementId: string, children: CanvasNode[] = []): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings: {}, children };
}

let dir: string;

function defaultFile(tree: unknown): string {
  const file = path.join(dir, "layout.json");
  writeFileSync(file, JSON.stringify(tree));
  return file;
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-layout-"));
  storedLayout.mockReset();
  storedLayout.mockResolvedValue(undefined);
  findStoredLayouts.mockClear();
  undeclareTemplates("core");
  undeclareTemplates("blog");
  declareLayout("core", CORE_PAGE_TYPE, { contentPath: CORE_LAYOUT_DEFAULT });
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("a record with content wins over the declared default", async () => {
  declareLayout("blog", "post", { contentPath: defaultFile([node("blog:default")]) });
  storedLayout.mockResolvedValue({ content: [node("core:container")] });

  expect((await loadLayout("post")).content).toEqual([node("core:container")]);
});

test("a record with no content falls to the declared default, bare ids qualified with the addon", async () => {
  declareLayout("blog", "post", { contentPath: defaultFile([node("sidebar")]) });
  storedLayout.mockResolvedValue({ content: [] });

  expect((await loadLayout("post")).content.map((entry) => entry.elementId)).toEqual(["blog:sidebar"]);
});

test("a type with no record and no default renders in the core layout", async () => {
  declareLayout("blog", "post", {});

  const content = (await loadLayout("post")).content;

  expect(content.map((entry) => entry.elementId)).toEqual([
    "core:header",
    "core:pagecontent",
    "core:footer",
  ]);
  expect(content[1].settings).toEqual({ name: "main" });
});

test("a type that nothing registers renders in the core layout", async () => {
  expect((await loadLayout("ghost")).content).toHaveLength(3);
});

test("a stored core layout reaches a type that falls back to it", async () => {
  declareLayout("blog", "post", {});
  storedLayout.mockImplementation(async (pageType) =>
    pageType === CORE_PAGE_TYPE ? { content: [node("core:container")] } : undefined
  );

  expect((await loadLayout("post")).content).toEqual([node("core:container")]);
});

test("the default file is read at registration, not on a load", async () => {
  const file = defaultFile([node("one")]);
  declareLayout("blog", "post", { contentPath: file });
  writeFileSync(file, JSON.stringify([node("two")]));

  expect((await loadLayout("post")).content[0].elementId).toBe("blog:one");
});

test("a default file that is not a tree counts as no default", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  declareLayout("blog", "post", { contentPath: defaultFile({ not: "a tree" }) });

  expect((await loadLayout("post")).content).toHaveLength(3);
});

test("one query reads the stored layouts of the type and of the core page type", async () => {
  declareLayout("blog", "post", {});

  await loadLayout("post");

  expect(findStoredLayouts).toHaveBeenCalledTimes(1);
  expect(findStoredLayouts).toHaveBeenCalledWith(["post", CORE_PAGE_TYPE]);
});

test("a layout saved after a load is read on the next load", async () => {
  await loadLayout(CORE_PAGE_TYPE);
  storedLayout.mockResolvedValue({ content: [node("core:new")] });

  expect((await loadLayout(CORE_PAGE_TYPE)).content[0].elementId).toBe("core:new");
});

test("re-registering a type reads its default again", async () => {
  declareLayout("blog", "post", { contentPath: defaultFile([node("one")]) });
  await loadLayout("post");

  undeclareTemplates("blog");
  declareLayout("blog", "post", { contentPath: defaultFile([node("two")]) });

  expect((await loadLayout("post")).content[0].elementId).toBe("blog:two");
});

const UUID = "0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";

function styledFiles(): { contentPath: string; stylesPath: string } {
  const contentPath = path.join(dir, "styled-layout.json");
  const stylesPath = path.join(dir, "styled-layout-styles.json");
  writeFileSync(contentPath, JSON.stringify([{ ...node("core:container"), key: `core:container-${UUID}` }]));
  writeFileSync(
    stylesPath,
    JSON.stringify({
      viewports: { desktop: { [`core:container-${UUID}`]: { padding: { value: { default: { top: 10 } } } } } },
    })
  );
  return { contentPath, stylesPath };
}

test("a default layout's styles are compiled and minified into the template options", async () => {
  declareLayout("blog", "post", styledFiles());

  const loaded = await loadLayout("post");

  expect(loaded.templateOptions.templateStylesheetContent).toBe(`.${nodeClass(loaded.content[0].key)}{padding-top:10px}`);
  expect(loaded.templateOptions.templateStylesheetPath).toBeUndefined();
});

test("a default layout's nodes get new keys, and its styles move to them", async () => {
  declareLayout("blog", "post", styledFiles());

  const loaded = await loadLayout("post");
  const key = loaded.content[0].key;

  expect(key).not.toBe(`core:container-${UUID}`);
  expect(Object.keys(loaded.styleSettings.viewports?.desktop ?? {})).toEqual([key]);
});

test("each registration gives the default new keys", async () => {
  const files = styledFiles();
  declareLayout("blog", "post", files);
  const first = (await loadLayout("post")).content[0].key;

  undeclareTemplates("blog");
  declareLayout("blog", "post", files);

  expect((await loadLayout("post")).content[0].key).not.toBe(first);
});

test("a default layout with no styles file has no stylesheet", async () => {
  declareLayout("blog", "post", { contentPath: defaultFile([node("core:container")]) });

  expect(layoutStylesheet(await loadLayout("post"))).toBeUndefined();
});

test("a stored layout carries its stylesheet path and no compiled content", async () => {
  declareLayout("blog", "post", styledFiles());
  storedLayout.mockResolvedValue({
    content: [node("core:container")],
    templateOptions: { templateStylesheetPath: "template/a.css?v=12345678" },
  });

  const loaded = await loadLayout("post");

  expect(loaded.templateOptions).toEqual({ templateStylesheetPath: "template/a.css?v=12345678" });
});

test("a stylesheet path wins over compiled content", () => {
  const content = [node("core:container")];

  expect(
    layoutStylesheet({
      content,
      styleSettings: {},
      templateOptions: { templateStylesheetPath: "template/a.css", templateStylesheetContent: ".a{}" },
    })
  ).toEqual({ path: "template/a.css" });
  expect(
    layoutStylesheet({ content, styleSettings: {}, templateOptions: { templateStylesheetContent: ".a{}" } })
  ).toEqual({ content: ".a{}" });
});

test("a type that falls back to the core layout gets the core layout's stylesheet", async () => {
  undeclareTemplates("core");
  declareLayout("core", CORE_PAGE_TYPE, styledFiles());
  declareLayout("blog", "post", {});

  const loaded = await loadLayout("post");

  expect(layoutStylesheet(loaded)).toEqual({ content: `.${nodeClass(loaded.content[0].key)}{padding-top:10px}` });
});

test("a type with its own layout content reports its own name as the template name", async () => {
  declareLayout("blog", "post", { contentPath: defaultFile([node("blog:default")]) });

  expect((await loadLayout("post")).templateName).toBe("post");
});

test("a type that falls back to the core layout reports the core page type", async () => {
  declareLayout("blog", "post", {});

  expect((await loadLayout("post")).templateName).toBe(CORE_PAGE_TYPE);
  expect((await loadLayout("ghost")).templateName).toBe(CORE_PAGE_TYPE);
});

test("with no layout content at all the template name is absent", async () => {
  undeclareTemplates("core");

  expect(await loadLayout("post")).not.toHaveProperty("templateName");
});
