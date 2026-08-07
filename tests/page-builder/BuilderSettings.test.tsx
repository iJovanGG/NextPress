// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { CanvasNode } from "NextPress/documents/tree";
import type { BuilderManager } from "NextPress/page-builder/hooks/useBuilderManager";
import type { SerializedPageElement } from "NextPress/page-builder/registry/types";
import type { ElementSettingField } from "NextPress/page-builder/element-settings/settingsTypes";
import { styleFields } from "NextPress/page-builder/element-settings/styleSettings";
import {
  containerSections,
  containerSettings,
  containerStyleSettings,
} from "NextPress/page-builder/elements/container";

// Server actions: the panel imports them, and they reach the database.
vi.mock("NextPress/page-builder/actions", () => ({ loadSettingOptions: vi.fn() }));
vi.mock("NextPress/media/actions", () => ({}));

const { default: BuilderSettings } = await import(
  "NextPress/page-builder/components/BuilderSettings"
);

afterEach(cleanup);

const KEY = "node-00000000-0000-4000-8000-000000000001";
const OTHER_KEY = "node-00000000-0000-4000-8000-000000000002";

const sections = { content: "Content", extra: "Extra", layout: "Layout" };

// Only what the panel reads; the rest of the manager is never called.
function setup(
  settings: ElementSettingField[],
  stored: Record<string, unknown> = {},
  elementSections: Record<string, string> | undefined = sections,
  {
    style = [],
    inherited = {},
    activeViewport = "desktop",
    hoverMode = false,
    darkMode = false,
    blocked = false,
    missing = false,
  }: {
    style?: ElementSettingField[];
    inherited?: Record<string, unknown>;
    activeViewport?: string;
    hoverMode?: boolean;
    darkMode?: boolean;
    blocked?: boolean;
    missing?: boolean;
  } = {}
) {
  const nodes: Record<string, CanvasNode> = {
    [KEY]: { key: KEY, elementId: "test:box", props: {}, settings: stored, children: [] },
    [OTHER_KEY]: { key: OTHER_KEY, elementId: "test:box", props: {}, settings: stored, children: [] },
  };
  const element = {
    id: "test:box",
    label: "Box",
    settings,
    styleSettings: styleFields(style),
    sections: elementSections,
  } as SerializedPageElement;
  const setSetting = vi.fn();
  const resetSetting = vi.fn();
  const setHoverMode = vi.fn();
  const builder = {
    selectedKey: KEY,
    nodeByKey: (key: string) => nodes[key],
    settingsFor: (key: string) => nodes[key].settings,
    inheritedFor: () => inherited,
    conditionValuesFor: (key: string) => ({ ...inherited, ...nodes[key].settings }),
    activeViewport,
    resetSetting,
    hoverMode,
    setHoverMode,
    darkMode,
    isBlocked: () => blocked,
    elementById: (id: string) => (id === element.id && !missing ? element : undefined),
    labelFor: () => "Box",
    setSetting,
  } as unknown as BuilderManager;

  const view = render(<BuilderSettings builder={builder} onClose={() => {}} />);

  // The real manager gives a new object on each change.
  function select(key: string) {
    view.rerender(<BuilderSettings builder={{ ...builder, selectedKey: key } as BuilderManager} onClose={() => {}} />);
  }

  function store(values: Record<string, unknown>) {
    for (const node of Object.values(nodes)) node.settings = { ...node.settings, ...values };
    select(KEY);
  }

  let focusCount = 0;
  // A request to show a setting, as a click on a link in the assistant chat makes it.
  function focus(settingKey: string) {
    const request = { nodeKey: KEY, settingKey, id: ++focusCount };
    view.rerender(<BuilderSettings builder={{ ...builder, focus: request } as BuilderManager} onClose={() => {}} />);
  }

  return { setSetting, resetSetting, setHoverMode, select, store, focus };
}

function openTab(name: "Content" | "Style" | "Advanced") {
  fireEvent.click(screen.getByRole("tab", { name }));
}

function sectionOrder() {
  return Array.from(document.querySelectorAll("button[aria-expanded]")).map((button) => button.textContent);
}

function header(name: string | RegExp) {
  return screen.getByRole("button", { name });
}

function fieldLabels() {
  return Array.from(document.querySelectorAll("aside div.flex.flex-col.gap-1 > span:first-child")).map(
    (label) => label.textContent
  );
}

// Opens the Advanced tab with only the given section open.
function openAdvancedSection(name: string) {
  openTab("Advanced");
  fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
  fireEvent.click(header(name));
}

const row = (label: string) => screen.getByText(label, { selector: "span" }).closest("div");

const fields: ElementSettingField[] = [
  { key: "title", type: "text", label: "Title", section: "content" },
  { key: "lead", type: "text", label: "Lead" },
  { key: "gap", type: "text", label: "Gap", section: "layout" },
  { key: "body", type: "text", label: "Body", section: "content" },
  { key: "showExtra", type: "boolean", label: "Show extra" },
  {
    key: "note",
    type: "text",
    label: "Note",
    section: "extra",
    condition: { terms: [{ name: "showExtra", value: true }] },
  },
];

describe("the tabs", () => {
  test("are Content, Style and Advanced, in this order, and the panel opens on Content", () => {
    setup(fields);

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Content", "Style", "Advanced"]);
    expect(screen.getByRole("tab", { name: "Content" }).getAttribute("aria-selected")).toBe("true");
    expect(fieldLabels()).toContain("Lead");
  });

  test("the Content tab has no Normal/Hover switch and no status line", () => {
    setup(fields, {}, sections, { style: [{ key: "tone", type: "color", label: "Tone", cssVariable: "--b-tone", hoverCssVariable: "--b-tone-h" }] });

    expect(screen.queryByRole("button", { name: "Hover" })).toBeNull();
    expect(screen.queryByText(/Editing/)).toBeNull();
  });
});

describe("a request to show a setting", () => {
  test("opens the closed section that holds it", () => {
    const { focus } = setup(fields);
    expect(screen.queryByText("Gap")).toBeNull();

    focus("gap");

    expect(screen.getByText("Gap")).toBeTruthy();
    expect(header("Layout").getAttribute("aria-expanded")).toBe("true");
  });

  test("switches to the Style tab for a style setting", () => {
    const { focus } = setup(fields, {}, sections, { style: [{ key: "tone", type: "text", label: "Tone" }] });

    focus("tone");

    expect(screen.getByRole("tab", { name: "Style" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Tone")).toBeTruthy();
  });

  test("switches to the Advanced tab and opens the section for an Advanced setting", () => {
    const { focus } = setup(fields);

    focus("minHeight");

    expect(screen.getByRole("tab", { name: "Advanced" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Min Height")).toBeTruthy();
  });

  test("is handled once: a later click on a tab is not undone", () => {
    const { focus } = setup(fields);
    focus("gap");

    openTab("Style");

    expect(screen.getByRole("tab", { name: "Style" }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("the sections", () => {
  test("the fields without a section show above the sections, in list order", () => {
    setup(fields);

    expect(fieldLabels()).toEqual(["Lead", "Show extra", "Title", "Body"]);
    const lead = screen.getByText("Lead");
    expect(lead.compareDocumentPosition(header("Content")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test("show in map order, and the first section starts open", () => {
    setup(fields, { showExtra: true });

    expect(sectionOrder()).toEqual(["Content", "Extra", "Layout"]);

    expect(header("Content").getAttribute("aria-expanded")).toBe("true");
    expect(header("Extra").getAttribute("aria-expanded")).toBe("false");
    expect(header("Layout").getAttribute("aria-expanded")).toBe("false");
  });

  test("a closed section renders no controls, and a click opens and closes it", () => {
    setup(fields);
    expect(screen.queryByText("Gap")).toBeNull();

    fireEvent.click(header("Layout"));
    expect(header("Layout").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Gap")).toBeTruthy();
    // Not an accordion: the first section stays open.
    expect(header("Content").getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(header("Layout"));
    expect(screen.queryByText("Gap")).toBeNull();

    fireEvent.click(header("Content"));
    expect(screen.queryByText("Title")).toBeNull();
  });

  test("a section hides when all its fields are hidden", () => {
    setup(fields);

    expect(screen.queryByRole("button", { name: "Extra" })).toBeNull();
  });

  test("the first section starts open when a condition hides it, and shows open when the condition passes", () => {
    const gated: ElementSettingField[] = [
      { key: "showExtra", type: "boolean", label: "Show extra" },
      {
        key: "note",
        type: "text",
        label: "Note",
        section: "extra",
        condition: { terms: [{ name: "showExtra", value: true }] },
      },
      { key: "gap", type: "text", label: "Gap", section: "layout" },
    ];
    const { store } = setup(gated, {}, { extra: "Extra", layout: "Layout" });

    expect(screen.queryByRole("button", { name: "Extra" })).toBeNull();
    // No other section opens in its place.
    expect(header("Layout").getAttribute("aria-expanded")).toBe("false");

    store({ showExtra: true });

    expect(header("Extra").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Note")).toBeTruthy();
  });

  test("a closed section with an invalid field shows the error mark", () => {
    const checked: ElementSettingField[] = [
      { key: "title", type: "text", label: "Title", section: "content" },
      { key: "slug", type: "text", label: "Slug", regex: "^[a-z]+$", section: "layout" },
    ];
    setup(checked, { slug: "Not valid" });

    expect(header(/^Layout/).textContent).toContain("has errors");
    expect(header("Layout has errors").getAttribute("aria-expanded")).toBe("false");
    expect(header("Content").textContent).not.toContain("has errors");
  });

  test("the open state resets when a different element is selected", () => {
    const { select } = setup(fields);

    fireEvent.click(header("Layout"));
    fireEvent.click(header("Content"));
    select(OTHER_KEY);

    expect(header("Content").getAttribute("aria-expanded")).toBe("true");
    expect(header("Layout").getAttribute("aria-expanded")).toBe("false");

    // Also when the first element is selected again.
    select(KEY);
    expect(header("Content").getAttribute("aria-expanded")).toBe("true");
    expect(header("Layout").getAttribute("aria-expanded")).toBe("false");
  });

  test("each tab keeps its own open sections", () => {
    setup(fields);

    fireEvent.click(header("Layout"));
    openTab("Advanced");
    expect(header("Spacing").getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(header("Size"));

    openTab("Content");
    expect(header("Layout").getAttribute("aria-expanded")).toBe("true");

    openTab("Advanced");
    expect(header("Size").getAttribute("aria-expanded")).toBe("true");
  });

  test("collapse all closes every section of the current tab only", () => {
    setup(fields);

    fireEvent.click(header("Layout"));
    openTab("Advanced");
    fireEvent.click(header("Size"));

    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.queryAllByRole("button", { expanded: true })).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Collapse all" })).toHaveProperty("disabled", true);

    openTab("Content");
    expect(header("Content").getAttribute("aria-expanded")).toBe("true");
    expect(header("Layout").getAttribute("aria-expanded")).toBe("true");
  });

  test("collapse all does not show when the tab has no sections", () => {
    setup([{ key: "title", type: "text", label: "Title" }], {}, undefined);

    expect(screen.queryByRole("button", { name: "Collapse all" })).toBeNull();
  });

  test("one map serves the Content and the Style tab, and a section with no field on a tab does not show there", () => {
    setup([{ key: "title", type: "text", label: "Title", section: "content" }], {}, sections, {
      style: [{ key: "tone", type: "color", label: "Tone", section: "layout", cssVariable: "--b-tone" }],
    });

    expect(sectionOrder()).toEqual(["Content"]);

    openTab("Style");
    expect(sectionOrder()).toEqual(["Layout"]);
    expect(header("Layout").getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(header("Layout"));
    expect(fieldLabels()).toEqual(["Tone"]);
  });
});

test("a missing element shows no tabs and no fields, only a message", () => {
  setup(fields, {}, sections, { missing: true });

  expect(screen.queryByRole("tab")).toBeNull();
  expect(fieldLabels()).toEqual([]);
  expect(screen.getByText("This element is missing from the registry.")).toBeTruthy();
});

test("a change to a field in a section stores its value", () => {
  const { setSetting } = setup(fields);

  fireEvent.change(screen.getAllByRole("textbox")[1], { target: { value: "Hello" } });

  expect(setSetting).toHaveBeenCalledWith(KEY, "title", "Hello");
});

describe("the Advanced tab", () => {
  test("shows the host sections in order, with Spacing open", () => {
    setup(fields);

    openTab("Advanced");

    expect(sectionOrder()).toEqual([
      "Spacing",
      "Attributes",
      "Size",
      "Position",
      "Flex & grid item",
      "Typography",
      "Background",
      "Border",
      "Effects",
      "Entrance Animation",
      "Responsive",
      "Behavior",
      "Custom CSS",
    ]);
    expect(header("Spacing").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Padding")).toBeTruthy();
    expect(screen.queryByText("Hide on")).toBeNull();
  });

  test("Hide on has one toggle for each viewport and applies to all viewports", () => {
    const { setSetting } = setup(fields, { hideOn: ["tablet"] }, sections, {
      inherited: { hideOn: ["mobile"] },
      activeViewport: "mobile",
    });
    openAdvancedSection("Responsive");

    const toggles = screen.getAllByRole("switch");
    expect(toggles.map((toggle) => toggle.getAttribute("aria-label"))).toEqual([
      "Desktop",
      "Notebook",
      "Tablet portrait",
      "Mobile",
    ]);
    expect(toggles.map((toggle) => toggle.getAttribute("aria-checked"))).toEqual(["false", "false", "true", "false"]);
    expect(screen.getByText("Applies to all viewports")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reset Hide on" })).toBeNull();

    fireEvent.click(toggles[0]);
    expect(setSetting).toHaveBeenCalledWith(KEY, "hideOn", ["desktop", "tablet"]);
  });

  test("the attribute fields show in their sections, in order", () => {
    setup(fields);

    openTab("Advanced");
    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    fireEvent.click(header("Attributes"));
    fireEvent.click(header("Custom CSS"));

    expect(fieldLabels()).toEqual(["CSS ID", "CSS Classes", "CSS", "Custom Attributes"]);
  });

  test("an inherited value shows as the placeholder of each part", () => {
    setup(fields, {}, sections, {
      inherited: { padding: { top: 20, left: 4, linked: false } },
      activeViewport: "tablet",
    });
    openAdvancedSection("Spacing");

    expect(screen.getAllByRole("spinbutton", { name: "top" })[0].getAttribute("placeholder")).toBe("20");
    expect(screen.getAllByRole("spinbutton", { name: "left" })[0].getAttribute("placeholder")).toBe("4");
    expect(screen.getAllByRole("spinbutton", { name: "right" })[0].getAttribute("placeholder")).toBe("–");
  });

  test("a field with its own value has a reset button, which resets only that field", () => {
    const { resetSetting } = setup(fields, { padding: { top: 1 } }, sections, { activeViewport: "tablet" });
    openAdvancedSection("Spacing");

    expect(screen.queryByRole("button", { name: "Reset Margin" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reset Padding" }));

    expect(resetSetting).toHaveBeenCalledWith(KEY, "padding");
  });

  test("a condition uses the inherited value", () => {
    setup(fields, {}, sections, { inherited: { backgroundType: "gradient" }, activeViewport: "mobile" });
    openAdvancedSection("Background");

    expect(fieldLabels()).toContain("Gradient");
  });

  test("always shows the Normal and Hover buttons, which switch the mode", () => {
    const { setHoverMode } = setup(fields);

    openTab("Advanced");

    expect(screen.getByRole("button", { name: "Normal" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Hover" }));
    expect(setHoverMode).toHaveBeenCalledWith(true);
  });

  test("in hover mode a field with a hover value is tinted, and a field with none is not", () => {
    setup(fields, {}, sections, { hoverMode: true, activeViewport: "tablet" });
    openAdvancedSection("Position");

    expect(screen.getByRole("button", { name: "Hover" }).getAttribute("aria-pressed")).toBe("true");
    expect(row("Z-index")?.hasAttribute("data-hover-field")).toBe(false);
    fireEvent.click(header("Position"));
    fireEvent.click(header("Spacing"));
    expect(row("Padding")?.hasAttribute("data-hover-field")).toBe(true);
    expect(screen.getByText("Editing hover: Tablet portrait (≤ 1024px)")).toBeTruthy();
  });
});

describe("dark values in the panel", () => {
  const style: ElementSettingField[] = [
    { key: "tone", type: "color", label: "Tone", cssVariable: "--box-tone", hoverCssVariable: "--box-tone-h", supportsDarkmode: true },
    { key: "columns", type: "number", label: "Columns", cssVariable: "--box-columns", hoverCssVariable: "--box-columns-h" },
  ];
  const tint = (label: string) => ({
    hover: row(label)?.hasAttribute("data-hover-field"),
    dark: row(label)?.hasAttribute("data-dark-field"),
    darkHover: row(label)?.hasAttribute("data-dark-hover-field"),
  });

  test.each([
    ["Editing", false, false],
    ["Editing hover", true, false],
    ["Editing dark", false, true],
    ["Editing dark hover", true, true],
  ])("the status line says %s", (text, hoverMode, darkMode) => {
    setup([], {}, undefined, { style, hoverMode, darkMode, activeViewport: "tablet" });
    openTab("Style");

    expect(screen.getByText(`${text}: Tablet portrait (≤ 1024px)`)).toBeTruthy();
  });

  test("the status line does not say hover when the tab has no field with a hover variable", () => {
    setup([], {}, undefined, {
      style: [{ key: "columns", type: "number", label: "Columns", cssVariable: "--box-columns" }],
      hoverMode: true,
      activeViewport: "tablet",
    });
    openTab("Style");

    expect(screen.getByText("Editing: Tablet portrait (≤ 1024px)")).toBeTruthy();
  });

  test("the status line does not say dark when the tab has no field with dark support", () => {
    setup([], {}, undefined, {
      style: [{ key: "columns", type: "number", label: "Columns", cssVariable: "--box-columns" }],
      darkMode: true,
      activeViewport: "tablet",
    });
    openTab("Style");

    expect(screen.getByText("Editing: Tablet portrait (≤ 1024px)")).toBeTruthy();
  });

  test("the status line on Advanced says Editing dark", () => {
    setup(fields, {}, sections, { darkMode: true });
    openTab("Advanced");

    expect(screen.getByText("Editing dark: Desktop (Any width)")).toBeTruthy();
  });

  test("a normal light value has no tint", () => {
    setup([], {}, undefined, { style });
    openTab("Style");

    expect(tint("Tone")).toEqual({ hover: false, dark: false, darkHover: false });
  });

  test("a field with dark support is tinted violet when the dark switch is on, and a field without is not", () => {
    setup([], {}, undefined, { style, darkMode: true });
    openTab("Style");

    expect(tint("Tone")).toEqual({ hover: false, dark: true, darkHover: false });
    expect(tint("Columns")).toEqual({ hover: false, dark: false, darkHover: false });
  });

  test("a field is tinted darker purple in dark hover mode, and a field without dark support only blue", () => {
    setup([], {}, undefined, { style, darkMode: true, hoverMode: true });
    openTab("Style");

    expect(tint("Tone")).toEqual({ hover: false, dark: false, darkHover: true });
    expect(tint("Columns")).toEqual({ hover: true, dark: false, darkHover: false });
  });

  describe("label icons", () => {
    const icons = (label: string) => ({
      viewport: row(label)?.querySelector("[data-viewport-icon]")?.getAttribute("data-viewport-icon"),
      moon: row(label)?.querySelector("[data-dark-icon]") !== null,
    });

    test("a field with a value for each viewport shows the viewport icon on a viewport other than Desktop", () => {
      setup([], {}, undefined, { style, activeViewport: "tablet" });
      openTab("Style");

      expect(icons("Tone")).toEqual({ viewport: "tablet", moon: false });
    });

    test("no viewport icon shows on Desktop", () => {
      setup([], {}, undefined, { style });
      openTab("Style");

      expect(icons("Tone")).toEqual({ viewport: undefined, moon: false });
    });

    test("a field that edits a dark value shows the moon, and a field without dark support does not", () => {
      setup([], {}, undefined, { style, darkMode: true, activeViewport: "mobile" });
      openTab("Style");

      expect(icons("Tone")).toEqual({ viewport: "mobile", moon: true });
      expect(icons("Columns")).toEqual({ viewport: "mobile", moon: false });
    });

    test("a field that edits a dark hover value shows the moon", () => {
      setup([], {}, undefined, { style, darkMode: true, hoverMode: true });
      openTab("Style");

      expect(icons("Tone").moon).toBe(true);
    });

    test("a field with one value for all viewports shows no viewport icon", () => {
      setup(fields, {}, sections, { activeViewport: "tablet" });
      openTab("Advanced");
      fireEvent.click(header("Custom CSS"));

      expect(icons("CSS").viewport).toBeUndefined();
    });
  });

  test("an empty dark input shows the light value as the placeholder", () => {
    const dark: ElementSettingField[] = [{ ...style[1], supportsDarkmode: true }];
    setup([], {}, undefined, { style: dark, darkMode: true, inherited: { columns: 3 } });
    openTab("Style");

    const columns = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(columns.value).toBe("");
    expect(columns.getAttribute("placeholder")).toBe("3");
  });
});

describe("the Style tab", () => {
  const style: ElementSettingField[] = [
    { key: "columns", type: "number", label: "Columns", cssVariable: "--box-columns", min: 1, max: 12 },
    { key: "tone", type: "color", label: "Tone", cssVariable: "--box-tone", hoverCssVariable: "--box-tone-hover" },
  ];

  test("shows the style fields with the active viewport's value, and says which viewport it edits", () => {
    const { setSetting } = setup([], { columns: 2 }, undefined, { style, activeViewport: "mobile" });
    openTab("Style");

    expect(fieldLabels()).toEqual(["Columns", "Tone"]);
    const columns = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(columns.value).toBe("2");
    expect(screen.getByText("Editing: Mobile (≤ 767px)")).toBeTruthy();

    fireEvent.change(columns, { target: { value: "4" } });
    expect(setSetting).toHaveBeenCalledWith(KEY, "columns", 4);
  });

  test("shows the inherited value as the placeholder, and has a reset button", () => {
    const { resetSetting } = setup([], { tone: "#ff0000" }, undefined, {
      style,
      inherited: { columns: 4 },
      activeViewport: "tablet",
    });
    openTab("Style");

    const columns = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(columns.value).toBe("");
    expect(columns.getAttribute("placeholder")).toBe("4");
    expect(screen.queryByRole("button", { name: "Reset Columns" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reset Tone" }));
    expect(resetSetting).toHaveBeenCalledWith(KEY, "tone");
  });

  test("an empty input with nothing under it is blank", () => {
    setup([], {}, undefined, { style });
    openTab("Style");

    const columns = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(columns.value).toBe("");
    expect(columns.getAttribute("placeholder") ?? "").toBe("");
  });

  test("in hover mode an empty input shows the normal value as the placeholder", () => {
    setup([], {}, undefined, { style, hoverMode: true, inherited: { columns: 3 } });
    openTab("Style");

    const columns = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(columns.value).toBe("");
    expect(columns.getAttribute("placeholder")).toBe("3");
  });

  test("shows the Normal and Hover buttons when a field has a hover variable", () => {
    const { setHoverMode } = setup([], {}, undefined, { style });
    openTab("Style");

    expect(screen.getByRole("button", { name: "Normal" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Hover" }));
    expect(setHoverMode).toHaveBeenCalledWith(true);
  });

  test("hides the Normal and Hover buttons when no field has a hover variable, but keeps the status line", () => {
    setup([], {}, undefined, { style: style.slice(0, 1) });
    openTab("Style");

    expect(screen.queryByRole("button", { name: "Hover" })).toBeNull();
    expect(screen.getByText("Editing: Desktop (Any width)")).toBeTruthy();
  });

  test("hides the Normal and Hover buttons when the only field with a hover variable is hidden by its condition", () => {
    const gated: ElementSettingField[] = [
      { ...style[1], condition: { terms: [{ name: "mode", value: "on" }] } },
      style[0],
    ];
    setup([{ key: "mode", type: "text", label: "Mode" }], {}, undefined, { style: gated });
    openTab("Style");

    expect(screen.queryByRole("button", { name: "Hover" })).toBeNull();
  });

  test("hover mode holds when the author changes tabs", () => {
    setup(fields, {}, sections, { style, hoverMode: true });

    openTab("Style");
    expect(screen.getByRole("button", { name: "Hover" }).getAttribute("aria-pressed")).toBe("true");
    openTab("Advanced");
    expect(screen.getByRole("button", { name: "Hover" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/^Editing hover:/)).toBeTruthy();
  });

  test("a field's condition reads the content values", () => {
    const { store } = setup([{ key: "mode", type: "text", label: "Mode" }], {}, undefined, {
      style: [{ ...style[0], condition: { terms: [{ name: "mode", value: "on" }] } }],
    });
    openTab("Style");
    expect(fieldLabels()).toEqual([]);

    store({ mode: "on" });
    expect(fieldLabels()).toEqual(["Columns"]);
  });
});

describe("the container", () => {
  const container = () => setup(containerSettings, {}, containerSections, { style: containerStyleSettings });

  test("the Content tab shows the layout, the width and the card unsectioned, and the tag in Additional", () => {
    container();

    expect(sectionOrder()).toEqual(["Additional"]);
    expect(fieldLabels()).toEqual(["Layout", "Content Width", "Card", "HTML Tag"]);
  });

  test("the Style tab shows the layout fields with no section", () => {
    container();
    openTab("Style");

    expect(sectionOrder()).toEqual([]);
    expect(fieldLabels()).toEqual([
      "Direction",
      "Content Max Width",
      "Justify Content",
      "Align Items",
      "Wrap",
      "Column Gap",
      "Row Gap",
    ]);
  });

  test("Layout offers Flexbox and Grid", () => {
    container();

    const layout = screen.getByText("Layout", { selector: "span" }).closest("div")!.querySelector("select")!;
    const offered = Array.from(layout.options).filter((option) => option.value !== "");
    expect(offered.map((option) => option.textContent)).toEqual(["Flexbox", "Grid"]);
  });

  test("Grid shows the grid fields and one Align Items, and hides the flexbox fields", () => {
    const { store } = container();
    store({ layout: "grid" });
    openTab("Style");

    const items = fieldLabels().slice(fieldLabels().indexOf("Content Max Width") + 1);
    expect(items).toEqual(["Columns", "Rows", "Auto Flow", "Justify Items", "Align Items", "Column Gap", "Row Gap"]);
  });

  test("Width and Min Height are on the Advanced tab, like on every element", () => {
    container();

    openAdvancedSection("Size");
    expect(fieldLabels()).toContain("Width");
    expect(fieldLabels()).toContain("Min Height");
  });

  test("the Link fields show for the a tag only", () => {
    const { store } = container();
    expect(fieldLabels()).not.toContain("Link");
    expect(fieldLabels()).not.toContain("Open in New Tab");

    store({ htmlTag: "a" });

    expect(fieldLabels()).toEqual(expect.arrayContaining(["HTML Tag", "Link", "Open in New Tab"]));
  });

  test("Content Max Width shows for Boxed only", () => {
    const { store } = container();
    openTab("Style");
    expect(fieldLabels()).toContain("Content Max Width");

    store({ contentWidth: "full" });

    expect(fieldLabels()).not.toContain("Content Max Width");
  });

  test("the HTML Tag field warns about a link in a link", () => {
    container();

    expect(screen.getByText(/a link in a link is not valid HTML/)).toBeTruthy();
  });
});

describe("a node that the role cannot edit", () => {
  const field = { key: "title", type: "text", label: "Title" } as ElementSettingField;

  test("the panel shows only the note, with no tabs and no fields", () => {
    setup([field], {}, sections, { blocked: true });

    expect(screen.getByText("Your role cannot edit this element.")).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("Title")).toBeNull();
  });

  test("an editable node shows no note", () => {
    setup([field]);

    expect(screen.queryByText("Your role cannot edit this element.")).toBeNull();
    expect(screen.getByText("Title")).toBeTruthy();
  });
});
