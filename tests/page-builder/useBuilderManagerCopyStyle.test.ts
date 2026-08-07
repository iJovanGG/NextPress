// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { useBuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import type { NodeStyles, StyleMap } from "NextPress/documents/styleMap";
import { readCopiedStyle } from "NextPress/page-builder/builderClipboard";
import { memoryStorage } from "./memoryStorage";
import { newNode, type CanvasNode } from "NextPress/documents/tree";

function element(id: string, overrides: Partial<SerializedPageElement> = {}): SerializedPageElement {
  return { id, label: id, ...overrides, settings: [], styleSettings: styleFields(overrides.styleSettings) } as SerializedPageElement;
}

const ELEMENTS = [
  element("box", { styleSettings: [{ key: "gap", type: "number" }, { key: "tone", type: "color" }] }),
  element("card", { styleSettings: [{ key: "gap", type: "number" }, { key: "edge", type: "number" }] }),
  element("plain"),
];

function setup(blocked: string[] = []) {
  return renderHook(() => useBuilderManager(ELEMENTS, blocked));
}

type Hook = ReturnType<typeof setup>;

// One node key with its entries, typed so that a record of two of them is one type.
const at = (key: string, entries: NodeStyles): Record<string, NodeStyles> => ({ [key]: entries });

function load(hook: Hook, tree: CanvasNode[], styles: StyleMap = {}) {
  act(() => hook.result.current.replaceTree(tree, styles));
}

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function sourceAndTarget(sourceId: string, targetId: string, styles: (source: string, target: string) => StyleMap) {
  const hook = setup();
  const source = newNode(sourceId);
  const target = { ...newNode(targetId), settings: { title: "keep me" } };
  load(hook, [source, target], styles(source.key, target.key));
  return { hook, source, target };
}

test("Paste style replaces the style of the target on every viewport, hover and dark value", () => {
  const { hook, source, target } = sourceAndTarget("box", "box", (s, t) => ({
    viewports: {
      desktop: { [s]: { gap: { value: { default: 4 } }, tone: { hoverValue: { dark: "#111" } } }, },
      mobile: { ...at(s, { backgroundColor: { value: { default: "red" } } }), ...at(t, { gap: { value: { default: 99 } } }) },
    },
  }));

  act(() => hook.result.current.copyStyle(source.key));
  act(() => {
    hook.result.current.pasteStyle(target.key);
  });

  const styles = hook.result.current.styles.viewports!;
  expect(styles.desktop[target.key]).toEqual({ gap: { value: { default: 4 } }, tone: { hoverValue: { dark: "#111" } } });
  expect(styles.mobile[target.key]).toEqual({ backgroundColor: { value: { default: "red" } } });
  expect(styles.desktop[source.key]).toEqual({ gap: { value: { default: 4 } }, tone: { hoverValue: { dark: "#111" } } });
});

test("a field with a value on the target and none in the copy is cleared", () => {
  const { hook, source, target } = sourceAndTarget("box", "box", (s, t) => ({
    viewports: { desktop: { ...at(s, { gap: { value: { default: 1 } } }), ...at(t, { tone: { value: { default: "blue" } }, backgroundColor: { value: { default: "red" } } }) } },
    nodes: { [t]: { customCss: "this {}" } },
  }));

  act(() => hook.result.current.copyStyle(source.key));
  act(() => {
    hook.result.current.pasteStyle(target.key);
  });

  expect(hook.result.current.styles.viewports!.desktop[target.key]).toEqual({ gap: { value: { default: 1 } } });
  expect(hook.result.current.styles.nodes?.[target.key]).toBeUndefined();
});

test("a value for all viewports is copied too", () => {
  const { hook, source, target } = sourceAndTarget("box", "plain", (s) => ({ nodes: { [s]: { customCss: "this { color: red }" } } }));

  act(() => hook.result.current.copyStyle(source.key));
  act(() => {
    hook.result.current.pasteStyle(target.key);
  });

  expect(hook.result.current.styles.nodes?.[target.key]).toEqual({ customCss: "this { color: red }" });
});

test("a host field applies to another element type, and an own field the target lacks is dropped", () => {
  const { hook, source, target } = sourceAndTarget("box", "plain", (s) => ({
    viewports: { desktop: { [s]: { backgroundColor: { value: { default: "red" } }, gap: { value: { default: 4 } } } } },
  }));

  act(() => hook.result.current.copyStyle(source.key));
  act(() => {
    hook.result.current.pasteStyle(target.key);
  });

  expect(hook.result.current.styles.viewports!.desktop[target.key]).toEqual({ backgroundColor: { value: { default: "red" } } });
});

test("an own field that the source element does not have stays on the target", () => {
  const { hook, source, target } = sourceAndTarget("box", "card", (s, t) => ({
    viewports: { desktop: { ...at(s, { gap: { value: { default: 4 } } }), ...at(t, { edge: { value: { default: 7 } }, gap: { value: { default: 9 } } }) } },
  }));

  act(() => hook.result.current.copyStyle(source.key));
  act(() => {
    hook.result.current.pasteStyle(target.key);
  });

  expect(hook.result.current.styles.viewports!.desktop[target.key]).toEqual({
    edge: { value: { default: 7 } },
    gap: { value: { default: 4 } },
  });
});

test("Paste style changes only the target: not its settings and not its children", () => {
  const hook = setup();
  const source = newNode("box");
  const child = newNode("box");
  const target = { ...newNode("box", [child]), settings: { title: "keep me" } };
  load(hook, [source, target], {
    viewports: { desktop: { [source.key]: { gap: { value: { default: 1 } } }, [child.key]: { gap: { value: { default: 5 } } } } },
  });

  act(() => hook.result.current.copyStyle(source.key));
  act(() => {
    hook.result.current.pasteStyle(target.key);
  });

  expect(hook.result.current.nodeByKey(target.key)!.settings).toEqual({ title: "keep me" });
  expect(hook.result.current.nodeByKey(target.key)!.children).toHaveLength(1);
  expect(hook.result.current.styles.viewports!.desktop[child.key]).toEqual({ gap: { value: { default: 5 } } });
});

test("one undo takes back a pasted style", () => {
  const { hook, source, target } = sourceAndTarget("box", "box", (s) => ({ viewports: { desktop: { [s]: { gap: { value: { default: 1 } } } } } }));
  act(() => hook.result.current.copyStyle(source.key));
  act(() => {
    hook.result.current.pasteStyle(target.key);
  });

  act(() => hook.result.current.undo());

  expect(hook.result.current.styles.viewports!.desktop[target.key]).toBeUndefined();
});

test("the style slot and the element slot are separate", () => {
  const { hook, source, target } = sourceAndTarget("box", "box", () => ({}));

  expect(hook.result.current.canPasteStyle(target.key)).toBe(false);

  act(() => hook.result.current.copy(source.key));
  expect(hook.result.current.canPasteStyle(target.key)).toBe(false);
  expect(hook.result.current.pasteCheck(target.key).copied).toBe(true);

  act(() => hook.result.current.copyStyle(source.key));
  expect(hook.result.current.canPasteStyle(target.key)).toBe(true);
  expect(hook.result.current.pasteCheck(target.key).copied).toBe(true);
});

test("the style slot does not hold the element, so a copy of a style is no element to paste", () => {
  const { hook, source, target } = sourceAndTarget("box", "box", () => ({}));

  act(() => hook.result.current.copyStyle(source.key));

  expect(hook.result.current.pasteCheck(target.key)).toEqual({ copied: false });
});

test("a role that cannot edit the target cannot paste a style on it, and can still copy one from it", () => {
  const hook = setup(["plain"]);
  const source = newNode("box");
  const target = newNode("plain");
  load(hook, [source, target], {});

  act(() => hook.result.current.copyStyle(target.key));

  expect(hook.result.current.canPasteStyle(target.key)).toBe(false);
  expect(hook.result.current.canPasteStyle(source.key)).toBe(true);
});

test("data that is not a style, and a failed read, are no style to paste", () => {
  const { hook, target } = sourceAndTarget("box", "box", () => ({}));

  localStorage.setItem("nextpress:builder:copied-style", "{not json");
  expect(hook.result.current.canPasteStyle(target.key)).toBe(false);

  localStorage.setItem("nextpress:builder:copied-style", JSON.stringify({ viewports: {} }));
  expect(hook.result.current.canPasteStyle(target.key)).toBe(false);

  vi.spyOn(localStorage, "getItem").mockImplementation(() => {
    throw new Error("Blocked");
  });
  expect(hook.result.current.canPasteStyle(target.key)).toBe(false);
});

test("a failed write shows an alert with the error", () => {
  const { hook, source } = sourceAndTarget("box", "box", () => ({}));
  const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
  vi.spyOn(localStorage, "setItem").mockImplementation(() => {
    throw new Error("Quota exceeded");
  });

  act(() => hook.result.current.copyStyle(source.key));

  expect(alert).toHaveBeenCalledWith(expect.stringContaining("Quota exceeded"));
});

test("a missing element can neither give nor take a style", () => {
  const hook = setup();
  const source = newNode("box");
  const ghost = newNode("ghost");
  load(hook, [source, ghost], { viewports: { desktop: at(source.key, { gap: { value: { default: 8 } } }) } });

  act(() => hook.result.current.copyStyle(source.key));
  let pasted = true;
  act(() => {
    pasted = hook.result.current.pasteStyle(ghost.key);
  });
  expect(pasted).toBe(false);
  expect(hook.result.current.styles.viewports?.desktop?.[ghost.key]).toBeUndefined();

  act(() => hook.result.current.copyStyle(ghost.key));
  expect(readCopiedStyle()?.elementId).toBe("box");
});
