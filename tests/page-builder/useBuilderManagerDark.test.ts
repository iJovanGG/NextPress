// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import { useBuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import type { StyleMap } from "NextPress/documents/styleMap";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import { newNode } from "NextPress/documents/tree";

const box = {
  id: "box",
  label: "box",
  settings: [],
  styleSettings: styleFields([
    { key: "tone", type: "color", cssVariable: "--box-tone", hoverCssVariable: "--box-tone-hover", supportsDarkmode: true },
    { key: "gap", type: "number", cssVariable: "--box-gap", hoverCssVariable: "--box-gap-hover" },
  ]),
} as unknown as SerializedPageElement;

function setup() {
  const { result } = renderHook(() => useBuilderManager([box]));
  const node = newNode("box");
  act(() => result.current.replaceTree([node]));
  const key = node.key;
  act(() => result.current.toggleSelected(key));
  return { result, key };
}

function load(result: ReturnType<typeof setup>["result"], styles: StyleMap) {
  const key = result.current.tree[0].key;
  act(() => result.current.replaceTree(result.current.tree, styles));
  act(() => result.current.toggleSelected(key));
}

describe("the dark switch", () => {
  test("starts off, and a change of selection does not reset it", () => {
    const { result, key } = setup();
    expect(result.current.darkMode).toBe(false);

    act(() => result.current.setDarkMode(true));
    act(() => result.current.toggleSelected(key));
    act(() => result.current.toggleSelected(key));

    expect(result.current.darkMode).toBe(true);
  });
});

describe("the four parts of a style entry", () => {
  test("a write goes to value.default when both switches are off", () => {
    const { result, key } = setup();
    act(() => result.current.setSetting(key, "tone", "#111111"));
    expect(result.current.styles.viewports?.desktop[key]).toEqual({ tone: { value: { default: "#111111" } } });
  });

  test("a write goes to value.dark when the dark switch is on", () => {
    const { result, key } = setup();
    act(() => result.current.setDarkMode(true));
    act(() => result.current.setSetting(key, "tone", "#222222"));
    expect(result.current.styles.viewports?.desktop[key]).toEqual({ tone: { value: { dark: "#222222" } } });
  });

  test("a write goes to hoverValue.default in hover mode", () => {
    const { result, key } = setup();
    act(() => result.current.setHoverMode(true));
    act(() => result.current.setSetting(key, "tone", "#333333"));
    expect(result.current.styles.viewports?.desktop[key]).toEqual({ tone: { hoverValue: { default: "#333333" } } });
  });

  test("a write goes to hoverValue.dark in hover mode with the dark switch on", () => {
    const { result, key } = setup();
    act(() => result.current.setHoverMode(true));
    act(() => result.current.setDarkMode(true));
    act(() => result.current.setSetting(key, "tone", "#444444"));
    expect(result.current.styles.viewports?.desktop[key]).toEqual({ tone: { hoverValue: { dark: "#444444" } } });
  });

  test("a field without supportsDarkmode writes its light part when the dark switch is on", () => {
    const { result, key } = setup();
    act(() => result.current.setDarkMode(true));
    act(() => result.current.setSetting(key, "gap", 4));
    act(() => result.current.setHoverMode(true));
    act(() => result.current.setSetting(key, "gap", 8));
    expect(result.current.styles.viewports?.desktop[key]).toEqual({
      gap: { value: { default: 4 }, hoverValue: { default: 8 } },
    });
  });

  test("a host field with supportsDarkmode writes its dark part, one without does not", () => {
    const { result, key } = setup();
    act(() => result.current.setDarkMode(true));
    act(() => result.current.setSetting(key, "backgroundColor", "#000000"));
    act(() => result.current.setSetting(key, "opacity", 0.5));
    expect(result.current.styles.viewports?.desktop[key]).toEqual({
      backgroundColor: { value: { dark: "#000000" } },
      opacity: { value: { default: 0.5 } },
    });
  });

  test("the panel shows the part that each field edits", () => {
    const { result, key } = setup();
    load(result, {
      viewports: {
        desktop: {
          [key]: {
            tone: { value: { default: "#111111", dark: "#222222" }, hoverValue: { default: "#333333", dark: "#444444" } },
            gap: { value: { default: 1 }, hoverValue: { default: 2 } },
          },
        },
      },
    });
    expect(result.current.settingsFor(key)).toEqual({ tone: "#111111", gap: 1 });
    act(() => result.current.setDarkMode(true));
    expect(result.current.settingsFor(key)).toEqual({ tone: "#222222", gap: 1 });
    act(() => result.current.setHoverMode(true));
    expect(result.current.settingsFor(key)).toEqual({ tone: "#444444", gap: 2 });
    act(() => result.current.setDarkMode(false));
    expect(result.current.settingsFor(key)).toEqual({ tone: "#333333", gap: 2 });
  });
});

describe("a reset", () => {
  const ENTRY = {
    value: { default: "#111111", dark: "#222222" },
    hoverValue: { default: "#333333", dark: "#444444" },
  };

  test.each([
    ["value.default", false, false, { value: { dark: "#222222" }, hoverValue: ENTRY.hoverValue }],
    ["value.dark", false, true, { value: { default: "#111111" }, hoverValue: ENTRY.hoverValue }],
    ["hoverValue.default", true, false, { value: ENTRY.value, hoverValue: { dark: "#444444" } }],
    ["hoverValue.dark", true, true, { value: ENTRY.value, hoverValue: { default: "#333333" } }],
  ])("of %s removes only that part", (_part, hover, dark, left) => {
    const { result, key } = setup();
    load(result, { viewports: { desktop: { [key]: { tone: ENTRY } } } });
    act(() => result.current.setHoverMode(hover));
    act(() => result.current.setDarkMode(dark));

    act(() => result.current.resetSetting(key, "tone"));

    expect(result.current.styles.viewports?.desktop[key]).toEqual({ tone: left });
  });
});

describe("the inherited values", () => {
  test("a dark value of a wider viewport is inherited", () => {
    const { result, key } = setup();
    load(result, { viewports: { desktop: { [key]: { tone: { value: { default: "#111111", dark: "#222222" } } } } } });
    act(() => result.current.setActiveViewport("tablet"));
    act(() => result.current.setDarkMode(true));

    expect(result.current.inheritedFor(key)).toEqual({ tone: "#222222" });
  });

  test("a light value of a narrower viewport is inherited over a wider dark value", () => {
    const { result, key } = setup();
    load(result, {
      viewports: {
        desktop: { [key]: { tone: { value: { default: "#111111", dark: "#222222" } } } },
        tablet: { [key]: { tone: { value: { default: "#333333" } } } },
      },
    });
    act(() => result.current.setActiveViewport("mobile"));
    act(() => result.current.setDarkMode(true));

    expect(result.current.inheritedFor(key)).toEqual({ tone: "#333333" });
  });

  test("a dark value of a narrower viewport is inherited over its light value", () => {
    const { result, key } = setup();
    load(result, {
      viewports: {
        desktop: { [key]: { tone: { value: { dark: "#222222" } } } },
        tablet: { [key]: { tone: { value: { default: "#333333", dark: "#444444" } } } },
      },
    });
    act(() => result.current.setActiveViewport("mobile"));
    act(() => result.current.setDarkMode(true));

    expect(result.current.inheritedFor(key)).toEqual({ tone: "#444444" });
  });

  test("a light hover value of a narrower viewport is inherited over a wider dark hover value", () => {
    const { result, key } = setup();
    load(result, {
      viewports: {
        desktop: { [key]: { tone: { hoverValue: { dark: "#222222" } } } },
        tablet: { [key]: { tone: { hoverValue: { default: "#333333" } } } },
      },
    });
    act(() => result.current.setActiveViewport("mobile"));
    act(() => result.current.setHoverMode(true));
    act(() => result.current.setDarkMode(true));

    expect(result.current.inheritedFor(key)).toEqual({ tone: "#333333" });
  });

  test("an empty dark input shows the light value of the viewport", () => {
    const { result, key } = setup();
    load(result, { viewports: { desktop: { [key]: { tone: { value: { default: "#111111" } } } } } });
    act(() => result.current.setDarkMode(true));

    expect(result.current.inheritedFor(key)).toEqual({ tone: "#111111" });
  });

  test("an empty dark hover input shows the light hover value", () => {
    const { result, key } = setup();
    load(result, {
      viewports: {
        desktop: { [key]: { tone: { value: { default: "#111111", dark: "#222222" }, hoverValue: { default: "#333333" } } } },
      },
    });
    act(() => result.current.setHoverMode(true));
    act(() => result.current.setDarkMode(true));

    expect(result.current.inheritedFor(key)).toEqual({ tone: "#333333" });
  });
});
