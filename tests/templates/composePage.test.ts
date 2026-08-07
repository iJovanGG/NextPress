import { beforeEach, expect, test, vi } from "vitest";
import type { CanvasNode } from "NextPress/documents/tree";

const loadRenderLayout = vi.fn<(pageType: string) => Promise<{ content: CanvasNode[]; templateName?: string }>>();
const layoutStylesheet = vi.fn<(layout: unknown) => { path: string } | { content: string } | undefined>();
vi.mock("NextPress/templates/loadTemplates", () => ({ loadRenderLayout, layoutStylesheet }));

const { composePage } = await import("NextPress/templates/composePage");

function node(elementId: string, children: CanvasNode[] = [], settings = {}): CanvasNode {
  return { key: `${elementId}-key`, elementId, props: {}, settings, children };
}

function region(name: string, children: CanvasNode[] = []): CanvasNode {
  return node("core:pagecontent", children, { name });
}

beforeEach(() => {
  loadRenderLayout.mockReset();
  layoutStylesheet.mockReset();
});

test("page content is spliced into the region of its type's layout", async () => {
  loadRenderLayout.mockResolvedValue({
    content: [node("core:header"), region("main"), node("core:footer")],
  });

  const composed = await composePage({ pageType: "post", content: [node("core:text")], elements: ["core:text"] });

  expect(loadRenderLayout).toHaveBeenCalledWith("post");
  expect(composed.tree.map((entry) => entry.elementId)).toEqual([
    "core:header",
    "core:pagecontent",
    "core:footer",
  ]);
  expect(composed.tree[1].children).toEqual([node("core:text")]);
  expect(composed.hasLayout).toBe(true);
  expect(composed.elements).toEqual(["core:footer", "core:header", "core:pagecontent", "core:text"]);
});

test("content of a region the layout lacks does not render, and is reported", async () => {
  loadRenderLayout.mockResolvedValue({ content: [region("main")] });

  const composed = await composePage({
    pageType: "post",
    content: { main: [node("core:text")], aside: [node("core:image")] },
    elements: [],
  });

  expect(composed.tree[0].children).toEqual([node("core:text")]);
  expect(JSON.stringify(composed.tree)).not.toContain("core:image");
  expect(composed.dormantContent).toEqual({ aside: [node("core:image")] });
});

test("a region the layout lacks that has no nodes is not reported", async () => {
  loadRenderLayout.mockResolvedValue({ content: [region("main")] });

  const composed = await composePage({
    pageType: "post",
    content: { main: [node("core:text")], aside: [] },
    elements: [],
  });

  expect(composed.dormantContent).toEqual({});
});

test("a layout with no region renders as it is, and the page content is left out", async () => {
  loadRenderLayout.mockResolvedValue({ content: [node("core:header")] });

  const composed = await composePage({ pageType: "post", content: [node("core:text")], elements: [] });

  expect(composed.tree.map((entry) => entry.elementId)).toEqual(["core:header"]);
  expect(composed.hasLayout).toBe(true);
  expect(composed.hasRegion).toBe(false);
});

test("a layout with no region reports no dormant content, since the save keeps it", async () => {
  loadRenderLayout.mockResolvedValue({ content: [node("core:header")] });

  const composed = await composePage({
    pageType: "post",
    content: { aside: [node("core:image")] },
    elements: [],
  });

  expect(composed.dormantContent).toEqual({});
});

test("a layout with a region reports it", async () => {
  loadRenderLayout.mockResolvedValue({ content: [region("main")] });

  const composed = await composePage({ pageType: "post", content: [], elements: [] });

  expect(composed.hasRegion).toBe(true);
});

test("the composed page carries the stylesheet of its layout", async () => {
  const layout = { content: [region("main")] };
  loadRenderLayout.mockResolvedValue(layout);
  layoutStylesheet.mockReturnValue({ path: "template/a.css" });

  const composed = await composePage({ pageType: "post", content: [], elements: [] });

  expect(layoutStylesheet).toHaveBeenCalledWith(layout);
  expect(composed.layoutStylesheet).toEqual({ path: "template/a.css" });
});

test("a type with an empty layout has no layout to lock", async () => {
  loadRenderLayout.mockResolvedValue({ content: [] });

  const composed = await composePage({ pageType: "post", content: [], elements: [] });

  expect(composed.hasLayout).toBe(false);
});

test("the composed page carries the template name that the layout load reported", async () => {
  loadRenderLayout.mockResolvedValue({ content: [region("main")], templateName: "page" });

  const composed = await composePage({ pageType: "post", content: [], elements: [] });

  expect(composed.templateName).toBe("page");
});

test("the composed page has no template name when the layout load reported none", async () => {
  loadRenderLayout.mockResolvedValue({ content: [] });

  const composed = await composePage({ pageType: "post", content: [], elements: [] });

  expect(composed).not.toHaveProperty("templateName");
});
