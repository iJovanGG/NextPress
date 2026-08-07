import { expect, test } from "vitest";
import { exportContent } from "NextPress/page-builder/exportContent";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";

function node(key: string, elementId: string, children: CanvasNode[] = []): CanvasNode {
  return { key, elementId, settings: {}, children } as CanvasNode;
}

const red = { color: { value: { default: "red" } } };
const blue = { color: { value: { default: "blue" } } };
const styles: StyleMap = {
  viewports: { desktop: { h: red, top: blue } },
  nodes: { h: { hideOn: ["mobile"] }, top: { hideOn: ["tablet"] } },
};

test("the export holds the content and only the styles of its nodes", () => {
  const heading = node("h", "core:heading");

  const exported = JSON.parse(exportContent({ main: [heading] }, styles));

  expect(exported.content).toEqual({ main: [heading] });
  expect(exported.styles).toEqual({
    viewports: { desktop: { h: red } },
    nodes: { h: { hideOn: ["mobile"] } },
  });
});
