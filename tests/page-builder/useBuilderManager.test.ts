// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { useBuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import type { StyleMap } from "NextPress/documents/styleMap";
import { FLEX_STRUCTURES, GRID_STRUCTURES } from "NextPress/page-builder/elements/containerStructures";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import { newNode } from "NextPress/documents/tree";

// The element list is the hook's only input, so the real one is passed rather
// than mocked. What is worth proving is the cap arithmetic and which selections
// a removal clears.

function element(
  id: string,
  overrides: Partial<SerializedPageElement> = {}
): SerializedPageElement {
  return {
    id,
    label: id,
    ...overrides,
    settings: overrides.settings ?? [],
    styleSettings: styleFields(overrides.styleSettings),
  } as SerializedPageElement;
}

const ELEMENTS = [
  element("group"),
  element("item"),
  element("solo", { maxChildren: 1 }),
  element("seeded", { initialChild: "item" }),
  element("leaf", { hasChildren: false }),
];

function setup() {
  return renderHook(() => useBuilderManager(ELEMENTS));
}

// A fixture goes in through replaceTree, which has no rule.
function addRoot(
  result: { current: ReturnType<typeof useBuilderManager> },
  elementId: string
): string {
  const node = newNode(elementId);
  act(() => result.current.replaceTree([node, ...result.current.tree], result.current.styles));
  return node.key;
}
test("a null parent is always roomy -- the canvas root has no cap", () => {
  const { result } = setup();

  expect(result.current.hasRoom(null)).toBe(true);
});

test("an element without maxChildren takes as many children as offered", () => {
  const { result } = setup();
  const group = addRoot(result, "group");

  act(() => result.current.add(group, 0, "item"));
  act(() => result.current.add(group, 1, "item"));

  expect(result.current.nodeByKey(group)?.children).toHaveLength(2);
});

// The arithmetic worth proving: reordering inside a full parent is not an
// arrival, so a capped container can still have its children rearranged.
test("reparenting within the same parent does not count as an arrival", () => {
  const { result } = setup();
  const solo = addRoot(result, "solo");

  act(() => result.current.add(solo, 0, "item"));
  const child = result.current.nodeByKey(solo)!.children[0].key;

  expect(result.current.hasRoom(solo)).toBe(false);
  expect(result.current.hasRoom(solo, child)).toBe(true);
});

test("a move into a full parent from elsewhere is refused", () => {
  const { result } = setup();
  const solo = addRoot(result, "solo");

  act(() => result.current.add(solo, 0, "item"));
  const outsider = addRoot(result, "item");
  act(() => result.current.move(outsider, solo, 1));

  expect(result.current.nodeByKey(solo)?.children).toHaveLength(1);
  expect(result.current.tree).toHaveLength(2);
});

test("a duplicate lands beside its original", () => {
  const { result } = setup();
  const group = addRoot(result, "group");

  act(() => result.current.duplicate(group));

  expect(result.current.tree).toHaveLength(2);
  expect(result.current.tree[1].elementId).toBe("group");
});

test("an element's initialChild is seeded on add", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  act(() => result.current.add(group, 0, "seeded"));
  const seeded = result.current.nodeByKey(group)!.children[0].key;

  expect(result.current.nodeByKey(seeded)?.children).toHaveLength(1);
  expect(result.current.nodeByKey(seeded)?.children[0].elementId).toBe("item");
});

test("removing the selected node clears the selection", () => {
  const { result } = setup();
  const group = addRoot(result, "group");

  act(() => result.current.toggleSelected(group));
  expect(result.current.selectedKey).toBe(group);

  act(() => result.current.remove(group));
  expect(result.current.selectedKey).toBeNull();
});

// A removed container takes its subtree with it, so a selected descendant is
// gone too and the selection must not survive it.
test("removing an ancestor of the selected node clears it too", () => {
  const { result } = setup();
  const group = addRoot(result, "group");

  act(() => result.current.add(group, 0, "item"));
  const child = result.current.nodeByKey(group)!.children[0].key;

  act(() => result.current.toggleSelected(child));
  act(() => result.current.remove(group));

  expect(result.current.selectedKey).toBeNull();
});

test("removing a sibling of the selected node leaves the selection", () => {
  const { result } = setup();
  const first = addRoot(result, "group");
  const second = addRoot(result, "item");

  act(() => result.current.toggleSelected(second));
  act(() => result.current.remove(first));

  expect(result.current.selectedKey).toBe(second);
});

test("replaceTree clears the selection, since the keys it named are gone", () => {
  const { result } = setup();
  const group = addRoot(result, "group");

  act(() => result.current.toggleSelected(group));
  act(() => result.current.replaceTree([]));

  expect(result.current.selectedKey).toBeNull();
  expect(result.current.tree).toEqual([]);
});

test("toggling the selected key deselects it", () => {
  const { result } = setup();
  const group = addRoot(result, "group");

  act(() => result.current.toggleSelected(group));
  act(() => result.current.toggleSelected(group));

  expect(result.current.selectedKey).toBeNull();
  expect(result.current.isSelected(group)).toBe(false);
});

// Adds a group with one item and returns both keys.
function addGroupWithItem(result: { current: ReturnType<typeof useBuilderManager> }) {
  const group = addRoot(result, "group");
  act(() => result.current.add(group, 0, "item"));
  return { group, item: result.current.nodeByKey(group)!.children[0].key };
}

test("a style write goes to the Desktop value in the style map, not to the node", () => {
  const { result } = setup();
  const group = addRoot(result, "group");

  act(() => result.current.setSetting(group, "padding", { top: 4 }));

  expect(result.current.styles.viewports?.desktop[group]).toEqual({ padding: { value: { default: { top: 4 } } } });
  expect(result.current.nodeByKey(group)?.settings).toEqual({});
  expect(result.current.settingsFor(group)).toEqual({ padding: { top: 4 } });
});

test("an attribute write and an element write go to the node", () => {
  const { result } = setup();
  const group = addRoot(result, "group");

  act(() => result.current.setSetting(group, "cssId", "hero"));
  act(() => result.current.setSetting(group, "title", "Hello"));

  expect(result.current.nodeByKey(group)?.settings).toEqual({ cssId: "hero", title: "Hello" });
  expect(result.current.styles).toEqual({});
});

test("a cleared style value leaves no empty entry", () => {
  const { result } = setup();
  const group = addRoot(result, "group");

  act(() => result.current.setSetting(group, "padding", { top: 4 }));
  act(() => result.current.setSetting(group, "padding", undefined));

  expect(result.current.styles.viewports).toEqual({});
});

test("a style key that an older save left in the node is not shown", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  const tree = [{ ...result.current.nodeByKey(group)!, settings: { padding: { top: 9 }, title: "Hi" } }];

  act(() => result.current.replaceTree(tree));

  expect(result.current.settingsFor(group)).toEqual({ title: "Hi" });
});

test("a delete removes the styles of the node and its subtree from every map", () => {
  const { result } = setup();
  const { group, item } = addGroupWithItem(result);
  const other = addRoot(result, "group");
  const styles: StyleMap = {
    viewports: {
      desktop: { [group]: { padding: { value: { default: 1 } } }, [item]: { margin: { value: { default: 2 } } }, [other]: { margin: { value: { default: 3 } } } },
      mobile: { [item]: { padding: { value: { default: 4 } } } },
    },
    nodes: { [item]: { customCss: "this {}" } },
  };
  act(() => result.current.replaceTree(result.current.tree, styles));

  act(() => result.current.remove(group));

  expect(result.current.styles).toEqual({
    viewports: { desktop: { [other]: { margin: { value: { default: 3 } } } } },
    nodes: {},
  });
});

test("a duplicate copies the styles of the node and its subtree to the new keys", () => {
  const { result } = setup();
  const { group, item } = addGroupWithItem(result);
  const styles: StyleMap = {
    viewports: {
      desktop: { [group]: { padding: { value: { default: 1 } } } },
      mobile: { [item]: { padding: { value: { default: 4 }, hoverValue: { default: 5 } } } },
    },
    nodes: { [item]: { customCss: "this {}" } },
  };
  act(() => result.current.replaceTree(result.current.tree, styles));

  act(() => result.current.duplicate(group));

  const copy = result.current.tree[1];
  const copiedItem = copy.children[0].key;
  expect(copy.key).not.toBe(group);
  expect(result.current.styles.viewports?.desktop[copy.key]).toEqual({ padding: { value: { default: 1 } } });
  expect(result.current.styles.viewports?.mobile[copiedItem]).toEqual({ padding: { value: { default: 4 }, hoverValue: { default: 5 } } });
  expect(result.current.styles.nodes?.[copiedItem]).toEqual({ customCss: "this {}" });
  expect(result.current.styles.viewports?.desktop[group]).toEqual({ padding: { value: { default: 1 } } });
});

test("a style write goes to the active viewport, and the panel shows that viewport's values", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  act(() => result.current.setSetting(group, "padding", { top: 1 }));

  act(() => result.current.setActiveViewport("tablet"));
  expect(result.current.settingsFor(group)).toEqual({});
  act(() => result.current.setSetting(group, "padding", { top: 3 }));

  expect(result.current.styles.viewports).toEqual({
    desktop: { [group]: { padding: { value: { default: { top: 1 } } } } },
    tablet: { [group]: { padding: { value: { default: { top: 3 } } } } },
  });
  expect(result.current.settingsFor(group)).toEqual({ padding: { top: 3 } });
});

test("the resolved values start from Desktop and apply each narrower viewport down to the asked one", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  const styles: StyleMap = {
    viewports: {
      desktop: { [group]: { padding: { value: { default: { top: 20, unit: "px" } } }, opacity: { value: { default: 1 } } } },
      notebook: { [group]: { padding: { value: { default: { left: 5 } } } } },
      tablet: { [group]: { opacity: { value: { default: 0.5 } } } },
    },
  };
  act(() => result.current.replaceTree(result.current.tree, styles));

  expect(result.current.resolvedStylesFor(group, "mobile")).toEqual({
    padding: { top: 20, left: 5, unit: "px" },
    opacity: 0.5,
  });
  expect(result.current.resolvedStylesFor(group, "desktop")).toEqual({ padding: { top: 20, unit: "px" }, opacity: 1 });

  act(() => result.current.setActiveViewport("tablet"));
  expect(result.current.inheritedFor(group)).toEqual({ padding: { top: 20, left: 5, unit: "px" }, opacity: 1 });
});

test("a field with one value for all viewports writes to the nodes map on any viewport", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  act(() => result.current.setActiveViewport("mobile"));

  act(() => result.current.setSetting(group, "hideOn", ["mobile"]));
  act(() => result.current.setSetting(group, "customCss", "this {}"));

  expect(result.current.styles.nodes).toEqual({ [group]: { hideOn: ["mobile"], customCss: "this {}" } });
  expect(result.current.styles.viewports).toBeUndefined();
  act(() => result.current.setActiveViewport("desktop"));
  expect(result.current.settingsFor(group)).toEqual({ hideOn: ["mobile"], customCss: "this {}" });
});

test("in hover mode a style write goes to the hover value of the active viewport", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  act(() => result.current.toggleSelected(group));
  act(() => result.current.setSetting(group, "opacity", 1));
  act(() => result.current.setActiveViewport("tablet"));
  act(() => result.current.setHoverMode(true));

  act(() => result.current.setSetting(group, "opacity", 0.5));

  expect(result.current.styles.viewports?.tablet[group]).toEqual({ opacity: { hoverValue: { default: 0.5 } } });
  expect(result.current.settingsFor(group)).toEqual({ opacity: 0.5 });
  expect(result.current.conditionValuesFor(group)).toEqual({ opacity: 1 });
});

test("in hover mode the inherited values are the hover values", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  const styles: StyleMap = { viewports: { desktop: { [group]: { opacity: { value: { default: 1 }, hoverValue: { default: 0.5 } } } } } };
  act(() => result.current.replaceTree(result.current.tree, styles));
  act(() => result.current.toggleSelected(group));
  act(() => result.current.setActiveViewport("mobile"));

  expect(result.current.inheritedFor(group)).toEqual({ opacity: 1 });
  act(() => result.current.setHoverMode(true));
  expect(result.current.inheritedFor(group)).toEqual({ opacity: 0.5 });
});

test("in hover mode an empty part shows the normal value, under the wider hover values", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  const styles: StyleMap = {
    viewports: {
      desktop: { [group]: { boxShadow: { value: { default: { x: 2, y: 4, color: "#000000" } }, hoverValue: { default: { color: "#ff0000" } } } } },
      tablet: { [group]: { boxShadow: { value: { default: { y: 8 } } } } },
    },
  };
  act(() => result.current.replaceTree(result.current.tree, styles));
  act(() => result.current.toggleSelected(group));
  act(() => result.current.setHoverMode(true));

  expect(result.current.inheritedFor(group)).toEqual({ boxShadow: { x: 2, y: 4, color: "#000000" } });
  act(() => result.current.setActiveViewport("tablet"));
  expect(result.current.inheritedFor(group)).toEqual({ boxShadow: { x: 2, y: 8, color: "#ff0000" } });
});

test("a reset in hover mode removes only the hover value", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  const styles: StyleMap = { viewports: { desktop: { [group]: { opacity: { value: { default: 1 }, hoverValue: { default: 0.5 } } } } } };
  act(() => result.current.replaceTree(result.current.tree, styles));
  act(() => result.current.toggleSelected(group));
  act(() => result.current.setHoverMode(true));

  act(() => result.current.resetSetting(group, "opacity"));

  expect(result.current.styles.viewports?.desktop[group]).toEqual({ opacity: { value: { default: 1 } } });
});

test("a change of selection resets hover mode, and the viewport stays", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  act(() => result.current.toggleSelected(group));
  act(() => result.current.setActiveViewport("mobile"));
  act(() => result.current.setHoverMode(true));

  act(() => result.current.toggleSelected(group));
  act(() => result.current.toggleSelected(group));

  expect(result.current.hoverMode).toBe(false);
  expect(result.current.activeViewport).toBe("mobile");
});

test("a reset removes only the active viewport's value", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  act(() => result.current.setSetting(group, "opacity", 1));
  act(() => result.current.setActiveViewport("mobile"));
  act(() => result.current.setSetting(group, "opacity", 0.5));

  act(() => result.current.resetSetting(group, "opacity"));

  expect(result.current.styles.viewports).toEqual({ desktop: { [group]: { opacity: { value: { default: 1 } } } } });
});

describe("element style settings", () => {
  const box = element("box", {
    settings: [{ key: "title", type: "text" }],
    styleSettings: [
      { key: "gap", type: "number", cssVariable: "--box-gap" },
      { key: "tone", type: "color", cssVariable: "--box-tone", hoverCssVariable: "--box-tone-hover" },
    ],
  });

  function addBox() {
    const hook = renderHook(() => useBuilderManager([box]));
    return { result: hook.result, key: addRoot(hook.result, "box") };
  }

  test("a write goes to the style map for the active viewport, not to the node", () => {
    const { result, key } = addBox();
    act(() => result.current.setSetting(key, "gap", 10));
    act(() => result.current.setActiveViewport("mobile"));

    act(() => result.current.setSetting(key, "gap", 4));
    act(() => result.current.setSetting(key, "title", "Hello"));

    expect(result.current.styles.viewports).toEqual({
      desktop: { [key]: { gap: { value: { default: 10 } } } },
      mobile: { [key]: { gap: { value: { default: 4 } } } },
    });
    expect(result.current.nodeByKey(key)?.settings).toEqual({ title: "Hello" });
    expect(result.current.settingsFor(key)).toEqual({ title: "Hello", gap: 4 });
    act(() => result.current.setActiveViewport("tablet"));
    expect(result.current.inheritedFor(key)).toEqual({ gap: 10 });
  });

  test("in hover mode a write goes to the normal value, unless the field has a hover variable", () => {
    const { result, key } = addBox();
    act(() => result.current.toggleSelected(key));
    act(() => result.current.setHoverMode(true));

    act(() => result.current.setSetting(key, "gap", 4));
    act(() => result.current.setSetting(key, "tone", "#ff0000"));

    expect(result.current.styles.viewports?.desktop[key]).toEqual({
      gap: { value: { default: 4 } },
      tone: { hoverValue: { default: "#ff0000" } },
    });
    expect(result.current.settingsFor(key)).toEqual({ gap: 4, tone: "#ff0000" });
  });

  test("a reset in hover mode removes the normal value of a field with no hover value", () => {
    const { result, key } = addBox();
    act(() => result.current.setSetting(key, "gap", 4));
    act(() => result.current.toggleSelected(key));
    act(() => result.current.setHoverMode(true));

    act(() => result.current.resetSetting(key, "gap"));

    expect(result.current.styles.viewports).toEqual({});
  });
});

describe("the container", () => {
  const CONTAINER = "core:container";

  test("a container added into a container gets Full Width, another element does not", () => {
    const { result } = renderHook(() => useBuilderManager([element(CONTAINER), element("item")]));
    const outer = addRoot(result, CONTAINER);
    const other = addRoot(result, CONTAINER);

    act(() => result.current.add(outer, 0, CONTAINER));
    act(() => result.current.add(other, 0, "item"));

    expect(result.current.nodeByKey(outer)!.children[0].settings).toEqual({ contentWidth: "full" });
    expect(result.current.nodeByKey(other)!.children[0].settings).toEqual({});
    expect(result.current.nodeByKey(outer)?.settings).toEqual({});
  });

  test("a container holds containers and other elements together", () => {
    const { result } = renderHook(() => useBuilderManager([element(CONTAINER), element("item")]));
    const key = addRoot(result, CONTAINER);

    act(() => result.current.add(key, 0, CONTAINER));
    act(() => result.current.add(key, 1, "item"));

    expect(result.current.nodeByKey(key)!.children.map((child) => child.elementId)).toEqual([CONTAINER, "item"]);
  });

  test("a container added into another element keeps the default", () => {
    const { result } = renderHook(() => useBuilderManager([element(CONTAINER), element("item")]));
    const item = addRoot(result, "item");

    act(() => result.current.add(item, 0, CONTAINER));

    expect(result.current.nodeByKey(item)!.children[0].settings).toEqual({});
  });
});

describe("the structure picker", () => {
  const CONTAINER = "core:container";
  const ELEMENTS = [element(CONTAINER), element("item"), element("group")];
  const structure = (label: string) => [...FLEX_STRUCTURES, ...GRID_STRUCTURES].find((each) => each.label === label)!;

  // The group is a fixture beside the container, which replaceTree would clear
  // the placed key for if it came after.
  function placed() {
    const hook = renderHook(() => useBuilderManager(ELEMENTS));
    const group = addRoot(hook.result, "group");
    act(() => hook.result.current.add(null, 0, CONTAINER));
    return { result: hook.result, key: hook.result.current.tree[0].key, group };
  }

  test("an added container is the just-placed one, another element is not", () => {
    const { result, key, group } = placed();
    expect(result.current.placedKey).toBe(key);

    act(() => result.current.add(group, 0, "item"));
    expect(result.current.placedKey).toBe(key);
  });

  test("the 1 structure writes the layout and a column direction, and adds no children", () => {
    const { result, key } = placed();

    act(() => result.current.applyStructure(key, structure("1")));

    expect(result.current.nodeByKey(key)).toMatchObject({ settings: { layout: "flex" }, children: [] });
    expect(result.current.styles.viewports).toEqual({
      desktop: { [key]: { flexDirection: { value: { default: "column" } } } },
    });
  });

  test("a row structure adds full width children with their widths and stacks them on Mobile", () => {
    const { result, key } = placed();

    act(() => result.current.applyStructure(key, structure("33 / 66")));

    const children = result.current.nodeByKey(key)!.children;
    expect(children.map((child) => [child.elementId, child.settings])).toEqual([
      [CONTAINER, { contentWidth: "full" }],
      [CONTAINER, { contentWidth: "full" }],
    ]);
    const [first, second] = children.map((child) => child.key);
    expect(result.current.nodeByKey(key)?.settings).toEqual({ layout: "flex" });
    expect(result.current.styles.viewports).toEqual({
      desktop: {
        [key]: { flexDirection: { value: { default: "row" } } },
        [first]: { width: { value: { default: { size: 33.33, unit: "%" } } } },
        [second]: { width: { value: { default: { size: 66.66, unit: "%" } } } },
      },
      mobile: {
        [key]: { flexDirection: { value: { default: "column" } } },
        [first]: { width: { value: { default: { size: 100, unit: "%" } } } },
        [second]: { width: { value: { default: { size: 100, unit: "%" } } } },
      },
    });
  });

  test("the 2 rows structure adds 2 children in a column, with no widths", () => {
    const { result, key } = placed();

    act(() => result.current.applyStructure(key, structure("2 rows")));

    expect(result.current.nodeByKey(key)!.children).toHaveLength(2);
    expect(result.current.styles.viewports).toEqual({ desktop: { [key]: { flexDirection: { value: { default: "column" } } } } });
  });

  test("a grid structure writes the columns and rows, 1 column on Mobile, and adds no children", () => {
    const { result, key } = placed();

    act(() => result.current.applyStructure(key, structure("3 × 2")));

    expect(result.current.nodeByKey(key)).toMatchObject({ settings: { layout: "grid" }, children: [] });
    expect(result.current.styles.viewports).toEqual({
      desktop: { [key]: { gridColumns: { value: { default: 3 } }, gridRows: { value: { default: 2 } } } },
      mobile: { [key]: { gridColumns: { value: { default: 1 } } } },
    });
  });

  test("a pick clears the just-placed key, and the children of a structure are not just placed", () => {
    const { result, key } = placed();

    act(() => result.current.applyStructure(key, structure("50 / 50")));

    expect(result.current.placedKey).toBeNull();
  });

  test("a drop of an element into the container clears the just-placed key", () => {
    const { result, key } = placed();

    act(() => result.current.add(key, 0, "item"));

    expect(result.current.placedKey).toBeNull();
  });

  test("a move into the container clears the just-placed key", () => {
    const { result, key, group } = placed();
    act(() => result.current.add(group, 0, "item"));
    const item = result.current.nodeByKey(group)!.children[0].key;
    expect(result.current.placedKey).toBe(key);

    act(() => result.current.move(item, key, 0));

    expect(result.current.placedKey).toBeNull();
  });

  test("closing the picker clears the just-placed key", () => {
    const { result } = placed();

    act(() => result.current.closePicker());

    expect(result.current.placedKey).toBeNull();
  });

  test("a loaded document has no just-placed container", () => {
    const { result } = placed();

    act(() => result.current.replaceTree([]));

    expect(result.current.placedKey).toBeNull();
  });
});

describe("the result of a tree change", () => {
  const CONTAINER = "core:container";
  const ELEMENTS = [element(CONTAINER), element("item"), element("solo", { maxChildren: 1 })];

  function setup() {
    return renderHook(() => useBuilderManager(ELEMENTS));
  }

  test("add returns the key of the new node", () => {
    const { result } = setup();

    let key: string | undefined;
    act(() => {
      key = result.current.add(null, 0, CONTAINER);
    });

    expect(key).toBe(result.current.tree[0].key);
  });

  test("add puts any element at the root", () => {
    const { result } = setup();

    let key: string | undefined;
    act(() => {
      key = result.current.add(null, 0, "item");
    });

    expect(key).toBe(result.current.tree[0].key);
    expect(result.current.tree[0].elementId).toBe("item");
  });

  test("a container added with openPicker off is not the just-placed one", () => {
    const { result } = setup();

    act(() => {
      result.current.add(null, 0, CONTAINER, { openPicker: false });
    });

    expect(result.current.tree).toHaveLength(1);
    expect(result.current.placedKey).toBeNull();
  });

  test("move reports success, and failure when a rule or the tree refuses it", () => {
    const { result } = setup();
    const target = addRoot(result, "item");
    const solo = addRoot(result, "solo");
    act(() => result.current.add(solo, 0, "item"));
    const inner = result.current.nodeByKey(solo)!.children[0].key;

    let intoFull: boolean | undefined;
    let intoSelf: boolean | undefined;
    let unknown: boolean | undefined;
    let moved: boolean | undefined;
    act(() => {
      intoFull = result.current.move(target, solo, 0);
    });
    act(() => {
      intoSelf = result.current.move(solo, solo, 0);
    });
    act(() => {
      unknown = result.current.move("missing", null, 0);
    });
    act(() => {
      moved = result.current.move(inner, target, 0);
    });

    expect(intoFull).toBe(false);
    expect(intoSelf).toBe(false);
    expect(unknown).toBe(false);
    expect(moved).toBe(true);
    expect(result.current.nodeByKey(target)?.children[0].key).toBe(inner);
  });

  test("remove reports whether the node existed", () => {
    const { result } = setup();
    const group = addRoot(result, "item");

    let removed: boolean | undefined;
    let again: boolean | undefined;
    act(() => {
      removed = result.current.remove(group);
    });
    act(() => {
      again = result.current.remove(group);
    });

    expect(removed).toBe(true);
    expect(again).toBe(false);
    expect(result.current.tree).toEqual([]);
  });

  test("duplicate returns the key of the copy, and nothing when the parent is full", () => {
    const { result } = setup();
    const solo = addRoot(result, "solo");
    act(() => result.current.add(solo, 0, "item"));
    const inner = result.current.nodeByKey(solo)!.children[0].key;
    const loose = addRoot(result, "item");

    let full: string | undefined = "unset";
    let copy: string | undefined;
    act(() => {
      full = result.current.duplicate(inner);
    });
    act(() => {
      copy = result.current.duplicate(loose);
    });

    expect(full).toBeUndefined();
    expect(copy).toBeDefined();
    expect(copy).not.toBe(loose);
    expect(result.current.nodeByKey(copy!)?.elementId).toBe("item");
    expect(result.current.tree).toHaveLength(3);
  });

  test("add refuses a full parent and returns nothing", () => {
    const { result } = setup();
    const solo = addRoot(result, "solo");
    act(() => result.current.add(solo, 0, "item"));

    let key: string | undefined = "unset";
    act(() => {
      key = result.current.add(solo, 1, "item");
    });

    expect(key).toBeUndefined();
    expect(result.current.nodeByKey(solo)?.children).toHaveLength(1);
  });
});

test("changes made in one batch each see the result of the one before", () => {
  const { result } = setup();
  const group = addRoot(result, "group");
  act(() => {
    result.current.add(group, 0, "item");
    result.current.add(group, 1, "item");
  });
  const [first, second] = result.current.nodeByKey(group)!.children.map((child) => child.key);

  act(() => {
    result.current.remove(second);
    result.current.duplicate(first);
  });

  const keys = result.current.nodeByKey(group)!.children.map((child) => child.key);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(first);
  expect(keys).not.toContain(second);
});

test("placementError says why an element cannot go under a parent", () => {
  const { result } = setup();
  const solo = addRoot(result, "solo");
  act(() => result.current.add(solo, 0, "item"));

  expect(result.current.placementError(solo, "item")).toContain("is full");
  expect(result.current.placementError(null, "item")).toBeUndefined();
  expect(result.current.placementError(solo, "item", result.current.nodeByKey(solo)?.children[0].key)).toBeUndefined();
});

test("an element without children takes none, so add and move refuse it", () => {
  const { result } = setup();
  const leaf = addRoot(result, "leaf");
  const group = addRoot(result, "group");
  let item: string | undefined;
  act(() => {
    item = result.current.add(group, 0, "item");
  });

  let added: string | undefined;
  let moved = true;
  act(() => {
    added = result.current.add(leaf, 0, "item");
  });
  act(() => {
    moved = result.current.move(item!, leaf, 0);
  });

  expect(added).toBeUndefined();
  expect(moved).toBe(false);
  expect(result.current.nodeByKey(leaf)?.children).toHaveLength(0);
  expect(result.current.placementError(leaf, "item")).toBe("leaf takes no children.");
});

test("setFilter stores a filter on the node and clears it with undefined", () => {
  const { result } = setup();
  const key = addRoot(result, "leaf");

  act(() => result.current.setFilter(key, { mode: "omit", expression: "user" }));
  expect(result.current.nodeByKey(key)?.filter).toEqual({ mode: "omit", expression: "user" });

  act(() => result.current.setFilter(key, undefined));
  expect(result.current.nodeByKey(key)).not.toHaveProperty("filter");
});
