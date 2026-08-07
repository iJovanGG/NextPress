// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { useBuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import { FLEX_STRUCTURES } from "NextPress/page-builder/elements/containerStructures";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import { newNode } from "NextPress/documents/tree";
import { coreElementId } from "NextPress/addon-runtime/elementIds";
import { REGION_ELEMENT_ID } from "NextPress/documents/regions";

const CONTAINER = coreElementId("container");

function element(id: string): SerializedPageElement {
  return { id, label: id, settings: [], styleSettings: styleFields() } as unknown as SerializedPageElement;
}

const ELEMENTS = [element("group"), element("item"), element(CONTAINER), element(REGION_ELEMENT_ID)];

function setup() {
  const { result } = renderHook(() => useBuilderManager(ELEMENTS));
  const document = () => ({ tree: result.current.tree, styles: result.current.styles });
  // A fixture goes in through replaceTree, which starts with no history.
  const load = (...elementIds: string[]) => {
    const nodes = elementIds.map((id) => newNode(id));
    act(() => result.current.replaceTree(nodes));
    return nodes.map((node) => node.key);
  };
  return { result, document, load };
}

test("undo and redo of add", () => {
  const { result, document, load } = setup();
  load("group");
  const before = document();

  act(() => void result.current.add(null, 1, "item"));
  const after = document();
  act(() => result.current.undo());
  expect(document()).toEqual(before);
  act(() => result.current.redo());
  expect(document()).toEqual(after);
});

test("undo and redo of move", () => {
  const { result, document, load } = setup();
  const [first] = load("group", "item");
  const before = document();

  act(() => void result.current.move(first, null, 2));
  const after = document();
  expect(after).not.toEqual(before);
  act(() => result.current.undo());
  expect(document()).toEqual(before);
  act(() => result.current.redo());
  expect(document()).toEqual(after);
});

test("undo and redo of duplicate", () => {
  const { result, document, load } = setup();
  const [key] = load("group");
  act(() => result.current.setSetting(key, "padding", { top: 4 }));
  const before = document();

  act(() => void result.current.duplicate(key));
  const after = document();
  expect(after.tree).toHaveLength(2);
  act(() => result.current.undo());
  expect(document()).toEqual(before);
  act(() => result.current.redo());
  expect(document()).toEqual(after);
});

test("undo and redo of applyStructure", () => {
  const { result, document, load } = setup();
  const [key] = load(CONTAINER);
  const before = document();

  act(() => result.current.applyStructure(key, FLEX_STRUCTURES[1]));
  const after = document();
  expect(after).not.toEqual(before);
  act(() => result.current.undo());
  expect(document()).toEqual(before);
  act(() => result.current.redo());
  expect(document()).toEqual(after);
});

test("undo and redo of setFilter", () => {
  const { result, document, load } = setup();
  const [key] = load("group");
  const before = document();

  act(() => result.current.setFilter(key, { type: "all", rules: [] } as never));
  const after = document();
  expect(after).not.toEqual(before);
  act(() => result.current.undo());
  expect(document()).toEqual(before);
  act(() => result.current.redo());
  expect(document()).toEqual(after);
});

test("undo of remove brings back the subtree and its styles", () => {
  const { result, document, load } = setup();
  const [key] = load("group");
  act(() => void result.current.add(key, 0, "item"));
  act(() => result.current.setSetting(key, "padding", { top: 4 }));
  const before = document();

  act(() => void result.current.remove(key));
  expect(result.current.tree).toEqual([]);
  act(() => result.current.undo());
  expect(document()).toEqual(before);
  act(() => result.current.redo());
  expect(result.current.tree).toEqual([]);
});

test("undo and redo of a setting edit on each target", () => {
  const { result, document, load } = setup();
  const [key] = load("group");
  // Node settings, all-viewport styles, per-viewport styles.
  const edits: Array<[string, unknown]> = [
    ["cssId", "hero"],
    ["animationName", "fade"],
    ["padding", { top: 4 }],
  ];
  for (const [name, value] of edits) {
    const before = document();
    act(() => result.current.setSetting(key, name, value));
    const after = document();
    expect(after).not.toEqual(before);
    act(() => result.current.undo());
    expect(document()).toEqual(before);
    act(() => result.current.redo());
    expect(document()).toEqual(after);
  }
});

test("undo of resetSetting brings the value back", () => {
  const { result, document, load } = setup();
  const [key] = load("group");
  act(() => result.current.setSetting(key, "padding", { top: 4 }));
  const before = document();

  act(() => result.current.resetSetting(key, "padding"));
  expect(document()).not.toEqual(before);
  act(() => result.current.undo());
  expect(document()).toEqual(before);
});

test("a new edit after an undo clears redo", () => {
  const { result, load } = setup();
  load("group");
  act(() => void result.current.add(null, 1, "item"));
  act(() => result.current.undo());
  expect(result.current.canRedo).toBe(true);

  act(() => void result.current.add(null, 1, "group"));
  expect(result.current.canRedo).toBe(false);
});

test("an edit with no change makes no step", () => {
  const { result, load } = setup();
  load("group");

  act(() => void result.current.remove("missing"));
  act(() => result.current.setFilter("missing", undefined));
  expect(result.current.canUndo).toBe(false);
});

test("after 101 edits, 100 undos are possible and the 101st is not", () => {
  const { result, load } = setup();
  load("group");
  for (let index = 0; index < 101; index++) act(() => void result.current.add(null, 0, "item"));

  for (let index = 0; index < 100; index++) act(() => result.current.undo());
  expect(result.current.canUndo).toBe(false);
  expect(result.current.tree).toHaveLength(2);
});

test("replaceTree clears the history", () => {
  const { result, load } = setup();
  load("group");
  act(() => void result.current.add(null, 1, "item"));
  act(() => result.current.undo());

  load("group");
  expect(result.current.canUndo).toBe(false);
  expect(result.current.canRedo).toBe(false);
});

test("the selection stays when its element is in the tree", () => {
  const { result, load } = setup();
  const [key] = load("group");
  act(() => result.current.select(key));
  act(() => void result.current.add(null, 1, "item"));
  act(() => result.current.undo());

  expect(result.current.selectedKey).toBe(key);
});

test("the selection and hover mode clear when the element is gone", () => {
  const { result, load } = setup();
  load("group");
  let key: string | undefined;
  act(() => {
    key = result.current.add(null, 1, "item");
  });
  act(() => result.current.select(key!));
  act(() => result.current.setHoverMode(true));

  act(() => result.current.undo());
  expect(result.current.selectedKey).toBeNull();
  expect(result.current.hoverMode).toBe(false);
});

test("undo closes the structure picker", () => {
  const { result, load } = setup();
  load();
  let key: string | undefined;
  act(() => {
    key = result.current.add(null, 0, CONTAINER);
  });
  expect(result.current.placedKey).toBe(key);

  act(() => result.current.undo());
  expect(result.current.placedKey).toBeNull();
});

function press(init: KeyboardEventInit, target: EventTarget = document) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  });
}

function withEdit() {
  const hook = setup();
  hook.load("group");
  act(() => void hook.result.current.add(null, 1, "item"));
  return hook;
}

test("Ctrl+Z and Cmd+Z undo, and the redo keys redo", () => {
  const { result } = withEdit();

  press({ key: "z", ctrlKey: true });
  expect(result.current.tree).toHaveLength(1);
  press({ key: "z", ctrlKey: true, shiftKey: true });
  expect(result.current.tree).toHaveLength(2);
  press({ key: "z", metaKey: true });
  expect(result.current.tree).toHaveLength(1);
  press({ key: "y", ctrlKey: true });
  expect(result.current.tree).toHaveLength(2);
  press({ key: "z", metaKey: true });
  press({ key: "Z", metaKey: true, shiftKey: true });
  expect(result.current.tree).toHaveLength(2);
});

test("the keys prevent the browser default", () => {
  withEdit();
  const event = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, cancelable: true });

  act(() => void document.dispatchEvent(event));
  expect(event.defaultPrevented).toBe(true);
});

test("the keys do nothing in a field with its own undo", () => {
  const { result } = withEdit();
  const fields = [
    document.createElement("input"),
    document.createElement("textarea"),
    document.createElement("select"),
    Object.assign(document.createElement("div"), {}),
  ];
  fields[3].setAttribute("contenteditable", "true");
  for (const field of fields) {
    document.body.append(field);
    press({ key: "z", ctrlKey: true }, field);
    field.remove();
  }

  expect(result.current.tree).toHaveLength(2);
});

test("the keys do nothing while a modal is open", () => {
  const { result } = withEdit();
  const modal = document.createElement("div");
  modal.setAttribute("aria-modal", "true");
  document.body.append(modal);

  press({ key: "z", ctrlKey: true });
  modal.remove();
  expect(result.current.tree).toHaveLength(2);
});

// Setting edits merge by their key and by the time between them.
function mergeSetup() {
  vi.useFakeTimers();
  const hook = setup();
  const [key] = hook.load("group");
  return { ...hook, key };
}

const setPadding = (hook: ReturnType<typeof setup>, key: string, top: number) =>
  act(() => hook.result.current.setSetting(key, "padding", { top }));

afterEach(() => vi.useRealTimers());

test("edits of one setting less than 2 seconds apart are one step", () => {
  const hook = mergeSetup();
  const before = hook.document();

  setPadding(hook, hook.key, 1);
  act(() => void vi.advanceTimersByTime(1500));
  setPadding(hook, hook.key, 2);
  act(() => void vi.advanceTimersByTime(1500));
  setPadding(hook, hook.key, 3);

  act(() => hook.result.current.undo());
  expect(hook.document()).toEqual(before);
  expect(hook.result.current.canUndo).toBe(false);
});

test("edits 2 seconds or more apart are two steps", () => {
  const hook = mergeSetup();

  setPadding(hook, hook.key, 1);
  act(() => void vi.advanceTimersByTime(2000));
  setPadding(hook, hook.key, 2);

  act(() => hook.result.current.undo());
  expect(hook.result.current.settingsFor(hook.key)).toEqual({ padding: { top: 1 } });
  expect(hook.result.current.canUndo).toBe(true);
});

test("a different viewport, setting, or element starts a new step", () => {
  const hook = mergeSetup();
  const other = newNode("item");
  act(() => hook.result.current.replaceTree([...hook.result.current.tree, other]));
  const { result } = hook;
  const steps = () => {
    let count = 0;
    while (result.current.canUndo) {
      act(() => result.current.undo());
      count++;
    }
    return count;
  };

  setPadding(hook, hook.key, 1);
  act(() => result.current.setActiveViewport("mobile"));
  setPadding(hook, hook.key, 1);
  act(() => result.current.setSetting(hook.key, "margin", { top: 1 }));
  act(() => result.current.setSetting(other.key, "margin", { top: 1 }));

  expect(steps()).toBe(4);
});

test("a content setting merges across viewports, a per-viewport style does not", () => {
  const hook = mergeSetup();
  const { result, key } = hook;

  act(() => result.current.setSetting(key, "cssId", "a"));
  act(() => result.current.setActiveViewport("mobile"));
  act(() => result.current.setSetting(key, "cssId", "b"));
  act(() => result.current.undo());
  expect(result.current.canUndo).toBe(false);

  setPadding(hook, key, 1);
  act(() => result.current.setActiveViewport("desktop"));
  setPadding(hook, key, 2);
  act(() => result.current.undo());
  expect(result.current.canUndo).toBe(true);
});

test("a reset is its own step", () => {
  const hook = mergeSetup();

  setPadding(hook, hook.key, 1);
  act(() => hook.result.current.resetSetting(hook.key, "padding"));
  setPadding(hook, hook.key, 2);

  act(() => hook.result.current.undo());
  act(() => hook.result.current.undo());
  expect(hook.result.current.settingsFor(hook.key)).toEqual({ padding: { top: 1 } });
});

test.each([
  ["an undo", (m: ReturnType<typeof useBuilderManager>) => m.undo()],
  ["endMerge", (m: ReturnType<typeof useBuilderManager>) => m.endMerge()],
  ["a non-setting edit", (m: ReturnType<typeof useBuilderManager>) => void m.add(null, 0, "item")],
])("%s ends a merge", (_name, ending) => {
  const hook = mergeSetup();
  const { result, key } = hook;
  setPadding(hook, key, 2);
  act(() => ending(result.current));
  const before = hook.document();
  setPadding(hook, key, 3);
  act(() => result.current.undo());

  expect(hook.document()).toEqual(before);
});

test("setSettingsAt writes all entries as one step", () => {
  const { result, document, load } = setup();
  const [key] = load("group");
  const before = document();
  const slot = { part: "value", mode: "default" } as const;

  act(() =>
    result.current.setSettingsAt(key, "desktop", [
      { settingKey: "cssId", slot, value: "hero" },
      { settingKey: "padding", slot, value: { top: 4 } },
    ])
  );

  expect(result.current.nodeByKey(key)?.settings).toEqual({ cssId: "hero" });
  expect(result.current.settingsFor(key)).toMatchObject({ cssId: "hero", padding: { top: 4 } });
  act(() => result.current.undo());
  expect(document()).toEqual(before);
  expect(result.current.canUndo).toBe(false);
});

function loadRegion() {
  const hook = setup();
  const region = newNode(REGION_ELEMENT_ID);
  region.settings = { name: "main" };
  act(() => hook.result.current.replaceTree([region]));
  return { ...hook, region: region.key };
}

const regionChildren = (hook: ReturnType<typeof loadRegion>) => hook.result.current.tree[0].children;

test("undo and redo of an add inside a region", () => {
  const hook = loadRegion();

  act(() => void hook.result.current.add(hook.region, 0, "item"));
  expect(regionChildren(hook)).toHaveLength(1);
  act(() => hook.result.current.undo());
  expect(regionChildren(hook)).toHaveLength(0);
  act(() => hook.result.current.redo());
  expect(regionChildren(hook)).toHaveLength(1);
});

test("undo of a remove inside a region brings back the node and its styles", () => {
  const hook = loadRegion();
  let child = "";
  act(() => {
    child = hook.result.current.add(hook.region, 0, "item")!;
  });
  act(() => hook.result.current.setSetting(child, "padding", { top: 4 }));
  const before = hook.document();

  act(() => void hook.result.current.remove(child));
  expect(regionChildren(hook)).toHaveLength(0);
  act(() => hook.result.current.undo());
  expect(hook.document()).toEqual(before);
});

test("undo of a move between a region and the root", () => {
  const hook = loadRegion();
  let child = "";
  act(() => {
    child = hook.result.current.add(hook.region, 0, "item")!;
  });
  const before = hook.document();

  act(() => void hook.result.current.move(child, null, 1));
  expect(regionChildren(hook)).toHaveLength(0);
  act(() => hook.result.current.undo());
  expect(hook.document()).toEqual(before);
});

test("replaceDocument is one undo step and keeps the history", () => {
  const { result, document, load } = setup();
  load("group");
  act(() => void result.current.add(null, 1, "item"));
  const before = document();
  const replacement = newNode("item");

  act(() => result.current.replaceDocument([replacement]));
  expect(result.current.tree).toEqual([replacement]);
  act(() => result.current.undo());

  expect(document()).toEqual(before);
  expect(result.current.canUndo).toBe(true);
});

test("a loaded document carries its dormant content, which undo and redo keep", () => {
  const { result } = setup();
  const aside = [newNode("item")];
  act(() => result.current.replaceTree([newNode("group")], {}, { aside }));
  expect(result.current.dormant).toEqual({ aside });

  act(() => void result.current.add(null, 1, "item"));
  act(() => result.current.undo());
  expect(result.current.dormant).toEqual({ aside });

  act(() => result.current.redo());
  expect(result.current.dormant).toEqual({ aside });
});

test("a document loaded with no dormant content has none", () => {
  const { result } = setup();
  act(() => result.current.replaceTree([newNode("group")]));

  expect(result.current.dormant).toEqual({});
});
