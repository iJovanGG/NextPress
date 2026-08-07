import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CanvasNode } from "NextPress/documents/tree";
import type { RegionContent } from "NextPress/documents/regions";
import { declareLayout, declarePageTemplate, undeclareTemplates } from "../helpers/templateDeclarations";

type Stored = { content: RegionContent; styleSettings?: object; templateOptions?: object };
const findStoredTemplate = vi.fn<(pageType: string, type: string) => Promise<Stored | undefined>>();
vi.mock("NextPress/db/queries/templates", () => ({ findStoredTemplate }));

const { loadPageTemplate } = await import("NextPress/templates/loadTemplates");

function node(elementId: string): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings: {}, children: [] };
}

// Default nodes get new keys at registration.
function withoutKeys(nodes: CanvasNode[] | undefined): Omit<CanvasNode, "key">[] {
  return (nodes ?? []).map(({ key: _key, ...rest }) => rest);
}

let dir: string;

function file(name: string, value: unknown): string {
  const full = path.join(dir, name);
  writeFileSync(full, JSON.stringify(value));
  return full;
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-page-template-"));
  findStoredTemplate.mockReset();
  findStoredTemplate.mockResolvedValue(undefined);
  undeclareTemplates("blog");
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("a type with no page template entry has none", async () => {
  declareLayout("blog", "post", {});

  expect(await loadPageTemplate("post")).toBeUndefined();
});

test("a declared page template with no record and no file has none", async () => {
  declarePageTemplate("blog", "post", {});

  expect(await loadPageTemplate("post")).toBeUndefined();
});

test("a record with content wins over the declared default", async () => {
  declarePageTemplate("blog", "post", { contentPath: file("start.json", [node("default")]) });
  findStoredTemplate.mockResolvedValue({ content: { main: [node("core:text")] }, styleSettings: {} });

  expect((await loadPageTemplate("post"))?.content).toEqual({ main: [node("core:text")] });
});

test("the default file is read by region, bare ids qualified with the addon", async () => {
  declarePageTemplate("blog", "post", {
    contentPath: file("start.json", { main: [node("intro")], aside: [node("core:text")] }),
  });

  const content = (await loadPageTemplate("post"))?.content as Record<string, CanvasNode[]>;

  expect(withoutKeys(content.main)).toEqual(withoutKeys([{ ...node("intro"), elementId: "blog:intro" }]));
  expect(withoutKeys(content.aside)).toEqual(withoutKeys([node("core:text")]));
});

test("a default flat tree is the content of the first region", async () => {
  declarePageTemplate("blog", "post", { contentPath: file("start.json", [node("core:text")]) });

  const content = (await loadPageTemplate("post"))?.content as CanvasNode[];

  expect(withoutKeys(content)).toEqual(withoutKeys([node("core:text")]));
});

test("the default styles file is the template's style settings, moved to the new keys", async () => {
  const entry = { padding: { value: { default: { top: 10 } } } };
  declarePageTemplate("blog", "post", {
    contentPath: file("start.json", { main: [node("intro")] }),
    stylesPath: file("start-styles.json", { viewports: { desktop: { "intro-key": entry } } }),
  });

  const loaded = await loadPageTemplate("post");
  const key = (loaded?.content as Record<string, CanvasNode[]>).main[0].key;

  expect(key).not.toBe("intro-key");
  expect(loaded?.styleSettings).toEqual({ viewports: { desktop: { [key]: entry } } });
});

test("a page template carries no stylesheet", async () => {
  declarePageTemplate("blog", "post", { contentPath: file("start.json", [node("core:text")]) });

  expect((await loadPageTemplate("post"))?.templateOptions).toEqual({});
});

test("a page template saved after a load is read on the next load", async () => {
  declarePageTemplate("blog", "post", {});
  await loadPageTemplate("post");
  findStoredTemplate.mockResolvedValue({ content: [node("core:text")] });

  expect((await loadPageTemplate("post"))?.content).toEqual([node("core:text")]);
});
