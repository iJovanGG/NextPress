// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { useBuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import { newNode } from "NextPress/documents/tree";

function element(id: string, overrides: Partial<SerializedPageElement> = {}): SerializedPageElement {
  return { id, label: id, ...overrides, settings: [], styleSettings: styleFields() } as SerializedPageElement;
}

const ELEMENTS = [element("group"), element("item"), element("plain")];

function setup() {
  return renderHook(() => useBuilderManager(ELEMENTS, ["item"]));
}

test("the picker list leaves a blocked element out while the lookup keeps it", () => {
  const { result } = setup();

  expect(result.current.placeableElements.map((entry) => entry.id)).toEqual(["group", "plain"]);
  expect(result.current.elementById("item")?.id).toBe("item");
});

test("a blocked element cannot be added", () => {
  const { result } = setup();
  const group = newNode("group");
  act(() => result.current.replaceTree([group]));
  let key: string | undefined;

  act(() => {
    key = result.current.add(group.key, 0, "item");
  });

  expect(key).toBeUndefined();
  expect(result.current.nodeByKey(group.key)?.children).toHaveLength(0);
  expect(result.current.placementError(group.key, "item")).toContain("role");
});

test("a blocked node on the page can be selected, moved and removed", () => {
  const { result } = setup();
  const blocked = newNode("item");
  const target = newNode("group");
  act(() => result.current.replaceTree([newNode("group", [blocked]), target]));
  let moved = false;

  act(() => result.current.select(blocked.key));
  act(() => {
    moved = result.current.move(blocked.key, target.key, 0);
  });

  expect(result.current.selectedKey).toBe(blocked.key);
  expect(moved).toBe(true);
  expect(result.current.parentKeyOf(blocked.key)).toBe(target.key);

  act(() => {
    result.current.remove(blocked.key);
  });

  expect(result.current.nodeByKey(blocked.key)).toBeUndefined();
});

test("a blocked node and its ancestors cannot be duplicated, another node can", () => {
  const { result } = setup();
  const blocked = newNode("item");
  const outer = newNode("group", [newNode("group", [blocked])]);
  const free = newNode("group", [newNode("plain")]);
  act(() => result.current.replaceTree([outer, free]));
  let copy: string | undefined;

  expect(result.current.isBlocked(blocked.key)).toBe(true);
  expect(result.current.isBlocked(outer.key)).toBe(false);
  expect(result.current.canDuplicate(blocked.key)).toBe(false);
  expect(result.current.canDuplicate(outer.key)).toBe(false);
  expect(result.current.canDuplicate(free.key)).toBe(true);

  act(() => {
    copy = result.current.duplicate(outer.key);
  });

  expect(copy).toBeUndefined();
  expect(result.current.tree).toHaveLength(2);
});
