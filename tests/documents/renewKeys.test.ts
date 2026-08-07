import { expect, test } from "vitest";
import type { CanvasNode } from "NextPress/documents/tree";
import { renewContentKeys, renewTreeKeys } from "NextPress/documents/renewKeys";

function node(key: string, children: CanvasNode[] = []): CanvasNode {
  return { key, elementId: "core:container", props: {}, settings: {}, children };
}

test("child nodes get new keys too, and their styles move with them", () => {
  const entry = { padding: { value: { default: { top: 10 } } } };

  const renewed = renewTreeKeys([node("parent", [node("child")])], {
    viewports: { desktop: { child: entry } },
    nodes: { child: { tag: "h2" } },
  });
  const childKey = renewed.content[0].children[0].key;

  expect(childKey).toMatch(/^core:container-[0-9a-f-]{36}$/);
  expect(renewed.styleSettings).toEqual({
    viewports: { desktop: { [childKey]: entry } },
    nodes: { [childKey]: { tag: "h2" } },
  });
});

test("a style entry for a key that is not in the content is dropped", () => {
  const renewed = renewTreeKeys([node("a")], { nodes: { missing: { tag: "h2" } } });

  expect(renewed.styleSettings).toEqual({ nodes: {} });
});

test("content by region gets new keys in every region", () => {
  const renewed = renewContentKeys({ main: [node("a")], aside: [node("b")] }, {});
  const regions = renewed.content as Record<string, CanvasNode[]>;

  expect(regions.main[0].key).not.toBe("a");
  expect(regions.aside[0].key).not.toBe("b");
});
