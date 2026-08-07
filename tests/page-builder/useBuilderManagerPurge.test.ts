// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { useBuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import type { StyleMap } from "NextPress/documents/styleMap";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";
import { newNode, type CanvasNode } from "NextPress/documents/tree";
import { memoryStorage } from "./memoryStorage";

function element(id: string): SerializedPageElement {
  return { id, label: id, settings: [], styleSettings: styleFields() } as unknown as SerializedPageElement;
}

const ELEMENTS = [element("group"), element("item"), element(REGION_ELEMENT_ID)];

function setup() {
  return renderHook(() => useBuilderManager(ELEMENTS));
}

type Hook = ReturnType<typeof setup>;

function load(hook: Hook, tree: CanvasNode[], styles: StyleMap = {}) {
  act(() => hook.result.current.replaceTree(tree, styles));
}

// "ghost" is in no registry, as when its addon is not active.
const sized = (...keys: string[]): StyleMap => ({
  viewports: { desktop: Object.fromEntries(keys.map((key) => [key, { width: { value: { default: 1 } } }])) },
});
const styledKeys = (styles: StyleMap) => Object.keys(styles.viewports?.desktop ?? {});

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

test("the count holds every missing node, also one inside another missing node", () => {
  const hook = setup();
  load(hook, [
    newNode("ghost", [newNode("ghost"), newNode("item")]),
    newNode("group", [newNode("ghost")]),
    newNode("item"),
  ]);

  expect(hook.result.current.missingCount(false)).toBe(3);
});

test("the count is 0 when every element is in the registry", () => {
  const hook = setup();
  load(hook, [newNode("group", [newNode("item")])]);

  expect(hook.result.current.missingCount(false)).toBe(0);
});

test("with a locked layout the count skips the nodes around the regions", () => {
  const hook = setup();
  const region = { ...newNode(REGION_ELEMENT_ID, [newNode("ghost"), newNode("item")]), settings: { name: "main" } };
  load(hook, [newNode("ghost"), newNode("group", [region])]);

  expect(hook.result.current.missingCount(true)).toBe(1);
  expect(hook.result.current.missingCount(false)).toBe(2);
});

test("the purge removes each missing node with its children and the styles of every removed node", () => {
  const hook = setup();
  const innerChild = newNode("item");
  const ghost = newNode("ghost", [innerChild]);
  const kept = newNode("item");
  load(hook, [ghost, newNode("group", [kept])], sized(ghost.key, innerChild.key, kept.key));

  act(() => hook.result.current.purgeMissing(false));

  const { tree, styles } = hook.result.current;
  expect(tree.map((node) => node.elementId)).toEqual(["group"]);
  expect(tree[0].children.map((node) => node.key)).toEqual([kept.key]);
  expect(styledKeys(styles)).toEqual([kept.key]);
});

test("with a locked layout the purge leaves the missing nodes around the regions", () => {
  const hook = setup();
  const layoutGhost = newNode("ghost");
  const region = { ...newNode(REGION_ELEMENT_ID, [newNode("ghost"), newNode("item")]), settings: { name: "main" } };
  load(hook, [layoutGhost, region]);

  act(() => hook.result.current.purgeMissing(true));

  const { tree } = hook.result.current;
  expect(tree.map((node) => node.key)).toEqual([layoutGhost.key, region.key]);
  expect(tree[1].children.map((node) => node.elementId)).toEqual(["item"]);
});

test("one undo brings the purged nodes and their styles back", () => {
  const hook = setup();
  const ghost = newNode("ghost", [newNode("item")]);
  load(hook, [ghost, newNode("ghost"), newNode("item")], sized(ghost.key));

  act(() => hook.result.current.purgeMissing(false));
  expect(hook.result.current.tree).toHaveLength(1);

  act(() => hook.result.current.undo());

  expect(hook.result.current.tree.map((node) => node.elementId)).toEqual(["ghost", "ghost", "item"]);
  expect(hook.result.current.tree[0].children).toHaveLength(1);
  expect(styledKeys(hook.result.current.styles)).toEqual([ghost.key]);
});

test("a purge with nothing missing adds no undo step", () => {
  const hook = setup();
  load(hook, [newNode("item")]);

  act(() => hook.result.current.purgeMissing(false));

  expect(hook.result.current.canUndo).toBe(false);
});

test("a purge clears the selection when the selected node is purged", () => {
  const hook = setup();
  const ghost = newNode("ghost", [newNode("item")]);
  const kept = newNode("item");
  load(hook, [ghost, kept]);
  act(() => hook.result.current.select(ghost.key));

  act(() => hook.result.current.purgeMissing(false));

  expect(hook.result.current.selectedKey).toBeNull();
});

test("a purge keeps the selection when the selected node stays", () => {
  const hook = setup();
  const kept = newNode("item");
  load(hook, [newNode("ghost"), kept]);
  act(() => hook.result.current.select(kept.key));

  act(() => hook.result.current.purgeMissing(false));

  expect(hook.result.current.selectedKey).toBe(kept.key);
});
