import { expect, test } from "vitest";
import { withoutOmittedLayout } from "NextPress/page-builder/canvas/shownTree";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";
import { treeNodes, type CanvasNode } from "NextPress/documents/tree";
import type { NodeFilter } from "NextPress/filters/filterModule";
import type { FilterContext } from "NextPress/filters/filterContext";

const CONTEXT: FilterContext = {
  page: { title: "Home", slug: "home", authorId: "u1", pageType: "page", status: "published", createdAt: "2026-01-01T00:00:00.000Z", options: {} },
};
const OMIT: NodeFilter = { mode: "omit", expression: "true" };

function node(key: string, elementId: string, children: CanvasNode[] = [], extra: Partial<CanvasNode> = {}): CanvasNode {
  return { key, elementId, props: {}, settings: {}, children, ...extra };
}
const region = (key: string, children: CanvasNode[] = [], extra: Partial<CanvasNode> = {}) =>
  node(key, REGION_ELEMENT_ID, children, { settings: { name: "main" }, ...extra });
const keysOf = (tree: CanvasNode[]) => treeNodes(tree).map((entry) => entry.key);

test("a layout node that its filter omits goes, with its subtree", () => {
  const tree = [node("header", "core:container", [node("logo", "core:heading")], { filter: OMIT })];

  expect(withoutOmittedLayout(tree, CONTEXT)).toEqual([]);
});

test("a layout node whose filter throws goes too", () => {
  const tree = [node("header", "core:container", [], { filter: { mode: "omit", expression: "(" } })];

  expect(withoutOmittedLayout(tree, CONTEXT)).toEqual([]);
});

test("a region below an omitted layout node goes with its content", () => {
  const tree = [node("wrap", "core:container", [region("r", [node("h", "core:heading")])], { filter: OMIT })];

  expect(withoutOmittedLayout(tree, CONTEXT)).toEqual([]);
});

test("an omitted region goes with its content", () => {
  const tree = [node("wrap", "core:container", [region("r", [node("h", "core:heading")], { filter: OMIT })])];

  expect(keysOf(withoutOmittedLayout(tree, CONTEXT))).toEqual(["wrap"]);
});

test("a node inside a region stays when its filter omits it", () => {
  const tree = [node("wrap", "core:container", [region("r", [node("h", "core:heading", [], { filter: OMIT })])])];

  expect(keysOf(withoutOmittedLayout(tree, CONTEXT))).toEqual(["wrap", "r", "h"]);
});
