// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { useBuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";
import { newNode, type CanvasNode } from "NextPress/documents/tree";
import { memoryStorage } from "./memoryStorage";

function element(id: string): SerializedPageElement {
  return { id, label: id, settings: [], styleSettings: styleFields() } as unknown as SerializedPageElement;
}

const ELEMENTS = [element("item"), element(REGION_ELEMENT_ID)];

function region(name: string, children: CanvasNode[] = []): CanvasNode {
  return { ...newNode(REGION_ELEMENT_ID, children), settings: { name } };
}

function setup(tree: CanvasNode[], dormant: Record<string, CanvasNode[]>) {
  const hook = renderHook(() => useBuilderManager(ELEMENTS));
  act(() => hook.result.current.replaceTree(tree, {}, dormant));
  return hook;
}

const keysIn = (hook: ReturnType<typeof setup>, name: string) =>
  hook.result.current.tree.find((node) => node.settings.name === name)?.children.map((node) => node.key);

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

test("a move appends the dormant nodes to the end of the target region, in order", () => {
  const existing = newNode("item");
  const [first, second] = [newNode("item"), newNode("item")];
  const hook = setup([region("main", [existing])], { aside: [first, second] });

  act(() => hook.result.current.moveDormant([{ from: "aside", to: "main" }]));

  expect(keysIn(hook, "main")).toEqual([existing.key, first.key, second.key]);
  expect(hook.result.current.dormant).toEqual({});
});

test("two moves to one target keep the order of the list", () => {
  const [fromAside, fromBanner] = [newNode("item"), newNode("item")];
  const hook = setup([region("main")], { aside: [fromAside], banner: [fromBanner] });

  act(() =>
    hook.result.current.moveDormant([
      { from: "aside", to: "main" },
      { from: "banner", to: "main" },
    ])
  );

  expect(keysIn(hook, "main")).toEqual([fromAside.key, fromBanner.key]);
});

test("a move leaves the other missing regions in place", () => {
  const banner = [newNode("item")];
  const hook = setup([region("main")], { aside: [newNode("item")], banner });

  act(() => hook.result.current.moveDormant([{ from: "aside", to: "main" }]));

  expect(hook.result.current.dormant).toEqual({ banner });
});

test("all the moves of one call are one undo step, and redo applies them again", () => {
  const moved = newNode("item");
  const aside = [moved];
  const hook = setup([region("main")], { aside });

  act(() => hook.result.current.moveDormant([{ from: "aside", to: "main" }]));
  act(() => hook.result.current.undo());

  expect(keysIn(hook, "main")).toEqual([]);
  expect(hook.result.current.dormant).toEqual({ aside });
  expect(hook.result.current.canUndo).toBe(false);

  act(() => hook.result.current.redo());

  expect(keysIn(hook, "main")).toEqual([moved.key]);
  expect(hook.result.current.dormant).toEqual({});
});

test("a move marks the document as changed", () => {
  const hook = setup([region("main")], { aside: [newNode("item")] });
  expect(hook.result.current.canUndo).toBe(false);

  act(() => hook.result.current.moveDormant([{ from: "aside", to: "main" }]));

  expect(hook.result.current.canUndo).toBe(true);
});

test("a move to a region the tree lacks changes nothing", () => {
  const aside = [newNode("item")];
  const hook = setup([region("main")], { aside });

  act(() => hook.result.current.moveDormant([{ from: "aside", to: "gone" }]));

  expect(hook.result.current.dormant).toEqual({ aside });
  expect(hook.result.current.canUndo).toBe(false);
});
