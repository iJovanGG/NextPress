// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { useBuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import type { StyleMap } from "NextPress/documents/styleMap";
import { memoryStorage } from "./memoryStorage";
import { newNode, type CanvasNode } from "NextPress/documents/tree";

function element(id: string, overrides: Partial<SerializedPageElement> = {}): SerializedPageElement {
  return { id, label: id, ...overrides, settings: [], styleSettings: styleFields() } as SerializedPageElement;
}

const ELEMENTS = [
  element("group"),
  element("item"),
  element("leaf", { hasChildren: false }),
  element("solo", { maxChildren: 1 }),
  element("picky", { childrenType: "item" }),
];

function setup(blocked: string[] = []) {
  return renderHook(() => useBuilderManager(ELEMENTS, blocked));
}

type Hook = ReturnType<typeof setup>;

function load(hook: Hook, tree: CanvasNode[], styles: StyleMap = {}) {
  act(() => hook.result.current.replaceTree(tree, styles));
}

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a copy pastes after a leaf, with new keys and the same content", () => {
  const hook = setup();
  const child = newNode("item");
  const group = { ...newNode("group", [child]), settings: { label: "x" }, filter: { mode: "include" as const, expression: "a" } };
  const leaf = newNode("leaf");
  load(hook, [group, leaf]);

  act(() => hook.result.current.copy(group.key));
  let pasted: string | undefined;
  act(() => {
    pasted = hook.result.current.paste(leaf.key);
  });

  const tree = hook.result.current.tree;
  expect(tree.map((node) => node.elementId)).toEqual(["group", "leaf", "group"]);
  expect(tree[2].key).toBe(pasted);
  expect(tree[2].key).not.toBe(group.key);
  expect(tree[2].children[0].key).not.toBe(child.key);
  expect(tree[2].children[0].elementId).toBe("item");
  expect(tree[2].settings).toEqual({ label: "x" });
  expect(tree[2].filter).toEqual(group.filter);
});

test("a paste on an element that takes children goes to its end", () => {
  const hook = setup();
  const source = newNode("item");
  const target = newNode("group", [newNode("item"), newNode("item")]);
  load(hook, [source, target]);

  act(() => hook.result.current.copy(source.key));
  let pasted: string | undefined;
  act(() => {
    pasted = hook.result.current.paste(target.key);
  });

  const children = hook.result.current.nodeByKey(target.key)!.children;
  expect(children).toHaveLength(3);
  expect(children[2].key).toBe(pasted);
});

test("a paste on the page root (null target) goes to the end of the root", () => {
  const hook = setup();
  const source = newNode("item");
  load(hook, [source, newNode("leaf")]);

  act(() => hook.result.current.copy(source.key));
  let pasted: string | undefined;
  act(() => {
    pasted = hook.result.current.paste(null);
  });

  const tree = hook.result.current.tree;
  expect(tree.map((node) => node.elementId)).toEqual(["item", "leaf", "item"]);
  expect(tree[2].key).toBe(pasted);
  expect(hook.result.current.pasteCheck(null)).toEqual({ copied: true, error: undefined });
});

test("a paste copies the styles of every node to the new keys", () => {
  const hook = setup();
  const child = newNode("item");
  const group = newNode("group", [child]);
  load(hook, [group], {
    viewports: { desktop: { [group.key]: { padding: { value: { default: 1 } } } }, mobile: { [child.key]: { padding: { hoverValue: { dark: 4 } } } } },
    nodes: { [child.key]: { customCss: "this {}" } },
  });

  act(() => hook.result.current.copy(group.key));
  act(() => {
    hook.result.current.paste(group.key);
  });

  const pasted = hook.result.current.nodeByKey(group.key)!.children.at(-1)!;
  expect(pasted.elementId).toBe("group");
  const styles = hook.result.current.styles;
  expect(styles.viewports?.desktop[pasted.key]).toEqual({ padding: { value: { default: 1 } } });
  expect(styles.viewports?.mobile[pasted.children[0].key]).toEqual({ padding: { hoverValue: { dark: 4 } } });
  expect(styles.nodes?.[pasted.children[0].key]).toEqual({ customCss: "this {}" });
  expect(styles.viewports?.desktop[group.key]).toEqual({ padding: { value: { default: 1 } } });
});

test("a paste selects the new element and one undo removes it", () => {
  const hook = setup();
  const source = newNode("leaf");
  load(hook, [source]);

  act(() => hook.result.current.copy(source.key));
  let pasted: string | undefined;
  act(() => {
    pasted = hook.result.current.paste(source.key);
  });
  expect(hook.result.current.selectedKey).toBe(pasted);
  expect(hook.result.current.tree).toHaveLength(2);

  act(() => hook.result.current.undo());

  expect(hook.result.current.tree).toHaveLength(1);
});

test("the check says there is no copy, then whether the target takes it", () => {
  const hook = setup();
  const source = newNode("group");
  const picky = newNode("picky");
  const solo = newNode("solo", [newNode("item")]);
  const open = newNode("group");
  load(hook, [source, picky, solo, open]);

  expect(hook.result.current.pasteCheck(open.key)).toEqual({ copied: false });

  act(() => hook.result.current.copy(source.key));

  expect(hook.result.current.pasteCheck(open.key)).toEqual({ copied: true });
  expect(hook.result.current.pasteCheck(picky.key)).toMatchObject({ copied: true, error: expect.stringContaining("does not take") });
  expect(hook.result.current.pasteCheck(solo.key)).toMatchObject({ copied: true, error: expect.stringContaining("full") });
});

test("a refused paste changes nothing and does not try another place", () => {
  const hook = setup();
  const source = newNode("group");
  const picky = newNode("picky");
  load(hook, [source, picky]);
  act(() => hook.result.current.copy(source.key));
  let pasted: string | undefined = "x";

  act(() => {
    pasted = hook.result.current.paste(picky.key);
  });

  expect(pasted).toBeUndefined();
  expect(hook.result.current.tree).toHaveLength(2);
});

test("a second hook, as a second tab, pastes what the first copied", () => {
  const first = setup();
  const second = setup();
  const source = newNode("item");
  const target = newNode("group");
  load(first, [source]);
  load(second, [target]);

  act(() => first.result.current.copy(source.key));
  act(() => {
    second.result.current.paste(target.key);
  });

  expect(second.result.current.nodeByKey(target.key)!.children).toHaveLength(1);
});

test("a role that cannot duplicate cannot copy", () => {
  const hook = setup(["item"]);
  const group = newNode("group", [newNode("item")]);
  load(hook, [group]);

  act(() => hook.result.current.copy(group.key));

  expect(hook.result.current.pasteCheck(group.key)).toEqual({ copied: false });
});

test("a copy with an element that the role cannot add is not pastable", () => {
  const writer = setup();
  const group = newNode("group", [newNode("item")]);
  load(writer, [group]);
  act(() => writer.result.current.copy(group.key));
  const reader = setup(["item"]);
  load(reader, [newNode("group")]);

  expect(reader.result.current.pasteCheck(reader.result.current.tree[0].key)).toEqual({ copied: false });
});

test("a copy of an element that this builder does not have is not pastable", () => {
  const hook = setup();
  const target = newNode("group");
  load(hook, [target]);
  localStorage.setItem(
    "nextpress:builder:copied-element",
    JSON.stringify({ marker: "nextpress-element", version: 1, node: newNode("ghost"), styles: {} })
  );

  expect(hook.result.current.pasteCheck(target.key)).toEqual({ copied: false });
});

test("data that is not a copy is not pastable", () => {
  const hook = setup();
  const target = newNode("group");
  load(hook, [target]);

  localStorage.setItem("nextpress:builder:copied-element", "{not json");
  expect(hook.result.current.pasteCheck(target.key)).toEqual({ copied: false });

  localStorage.setItem("nextpress:builder:copied-element", JSON.stringify({ node: newNode("item") }));
  expect(hook.result.current.pasteCheck(target.key)).toEqual({ copied: false });
});

test("a failed write shows an alert with the error and a failed read is no copy", () => {
  const hook = setup();
  const source = newNode("item");
  load(hook, [source]);
  const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
  vi.spyOn(localStorage, "setItem").mockImplementation(() => {
    throw new Error("Quota exceeded");
  });

  act(() => hook.result.current.copy(source.key));

  expect(alert).toHaveBeenCalledWith(expect.stringContaining("Quota exceeded"));

  vi.spyOn(localStorage, "getItem").mockImplementation(() => {
    throw new Error("Blocked");
  });

  expect(hook.result.current.pasteCheck(source.key)).toEqual({ copied: false });
});

// "ghost" is in no registry, as when its addon is not active.
test("a missing element cannot be duplicated or copied, nor can a container that holds one", () => {
  const hook = setup();
  const ghost = newNode("ghost");
  const holder = newNode("group", [newNode("ghost")]);
  const whole = newNode("item");
  load(hook, [ghost, holder, whole]);

  expect(hook.result.current.canDuplicate(ghost.key)).toBe(false);
  expect(hook.result.current.canDuplicate(holder.key)).toBe(false);
  expect(hook.result.current.canDuplicate(whole.key)).toBe(true);

  act(() => {
    hook.result.current.duplicate(ghost.key);
    hook.result.current.copy(ghost.key);
  });

  expect(hook.result.current.tree).toHaveLength(3);
  expect(hook.result.current.pasteCheck(null).copied).toBe(false);
});

test("a paste check refuses a missing target with a reason", () => {
  const hook = setup();
  const source = newNode("item");
  const ghost = newNode("ghost");
  load(hook, [source, ghost]);

  act(() => hook.result.current.copy(source.key));

  expect(hook.result.current.pasteCheck(ghost.key)).toEqual({
    copied: true,
    error: "ghost is missing from the registry.",
  });
  let pasted: string | undefined;
  act(() => {
    pasted = hook.result.current.paste(ghost.key);
  });
  expect(pasted).toBeUndefined();
  expect(hook.result.current.nodeByKey(ghost.key)!.children).toHaveLength(0);
});

test("an element cannot be added or moved into a missing element", () => {
  const hook = setup();
  const ghost = newNode("ghost");
  const item = newNode("item");
  load(hook, [ghost, item]);

  expect(hook.result.current.placementError(ghost.key, "item")).toBe("ghost is missing from the registry.");
  expect(hook.result.current.placementError(ghost.key, "item", item.key)).toBe("ghost is missing from the registry.");
  let moved = true;
  act(() => {
    moved = hook.result.current.move(item.key, ghost.key, 0);
  });
  expect(moved).toBe(false);
});

test("a missing element can still be moved and removed", () => {
  const hook = setup();
  const ghost = newNode("ghost", [newNode("item")]);
  const group = newNode("group");
  load(hook, [ghost, group]);

  act(() => {
    hook.result.current.move(ghost.key, group.key, 0);
  });
  expect(hook.result.current.nodeByKey(group.key)!.children.map((node) => node.key)).toEqual([ghost.key]);

  act(() => {
    hook.result.current.remove(ghost.key);
  });
  expect(hook.result.current.nodeByKey(ghost.key)).toBeUndefined();
});
