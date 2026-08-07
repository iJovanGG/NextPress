import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

beforeEach(() => {
  for (const element of nextpressRegistries.elements.values()) {
    nextpressRegistries.elements.unregisterAddon(element.owner);
  }
});
afterEach(() => vi.restoreAllMocks());

const TONE = { key: "tone", type: "color", cssVariable: "--w-tone" };
const TITLE = { key: "title", type: "typography", cssTarget: ".title" };

function register(styleSettings: unknown[], settings: unknown[] = []) {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  nextpressRegistries.elements.register(
    testAddon("widgets", { pageElements: [{ name: "slider", styleSettings, settings } as never] })
  );
  const element = nextpressRegistries.elements.get("widgets:slider");
  return { element, kept: element?.styleSettings?.map((field) => field.key), warn };
}

describe("typography style fields with a css target", () => {
  test("a field with a target is kept, with no warning", () => {
    const { kept, warn } = register([TONE, TITLE]);
    expect(kept).toEqual(["tone", "title"]);
    expect(warn).not.toHaveBeenCalled();
  });

  test("hasHover gives a hover value, and no hasHover gives none", () => {
    const { element } = register([TITLE, { ...TITLE, key: "lead", cssTarget: ".lead", hasHover: true }]);
    expect(element?.styleSettings).toEqual([
      expect.objectContaining({ key: "title", perViewport: true, hasHover: false }),
      expect.objectContaining({ key: "lead", perViewport: true, hasHover: true }),
    ]);
  });

  test("a field with both a variable and a target is refused", () => {
    const { kept, warn } = register([TONE, { ...TITLE, cssVariable: "--w-title" }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "title": a style field needs a cssVariable or a cssTarget, not both'));
  });

  test("a field with neither is refused", () => {
    const { kept, warn } = register([TONE, { key: "title", type: "typography" }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "title": a style field needs a cssVariable or a cssTarget'));
  });

  test.each([
    ["an empty target", ""],
    ["a blank target", "   "],
    ["a comma", ".a, .b"],
    ["a brace", ".a { color: red }"],
    ["a semicolon", ".a;color:red"],
    ["a pseudo-class", ".a:hover"],
    ["a pseudo-element", ".a::before"],
    ["the ampersand", "&"],
    ["an at sign", "@media"],
    ["a quote", '.a[x="y"]'],
    ["a bracket", ".a[x]"],
    ["a leading child sign", "> .a"],
    ["two dots", ".."],
    ["a lone hash", "#"],
    ["a lone dash", "-"],
    ["a class that starts with a digit", ".2a"],
    ["not a string", 5],
  ])("%s is refused", (_case, target) => {
    const { kept, warn } = register([TONE, { ...TITLE, cssTarget: target }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "title": the cssTarget'));
  });

  test.each([".title", "h2", ".card .title", ".card > .title", "#main .title", "div.card > p.lead", ".np-core-heading__title"])(
    "the target %j is kept",
    (target) => {
      const { kept, warn } = register([{ ...TITLE, cssTarget: target }]);
      expect(kept).toEqual(["title"]);
      expect(warn).not.toHaveBeenCalled();
    }
  );

  test("a hover variable on a target field is refused", () => {
    const { kept, warn } = register([TONE, { ...TITLE, hoverCssVariable: "--w-title-hover" }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("hoverCssVariable"));
  });

  test("hasHover on a variable field is ignored", () => {
    const { element, warn } = register([{ key: "other", type: "color", cssVariable: "--w-other", hasHover: true }]);
    expect(element?.styleSettings).toEqual([expect.objectContaining({ key: "other", hasHover: false })]);
    expect(warn).not.toHaveBeenCalled();
  });

  test("cssProperty on a typography field is refused", () => {
    const { kept, warn } = register([TONE, { ...TITLE, cssProperty: "color" }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("cssProperty"));
  });

  test("a content field with a target is refused", () => {
    const { element, warn } = register([], [{ key: "bad", type: "color", cssTarget: ".bad" }]);
    expect(element?.settings).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("a content field cannot have cssTarget"));
  });

  test.each(["cssTarget", "cssProperty"])("a repeater sub-field with %s is refused", (property) => {
    const { element, warn } = register(
      [],
      [{ key: "slides", type: "repeater", fields: [{ key: "heading", type: "text", [property]: ".x" }] }]
    );
    expect(element?.settings).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`cannot declare "${property}"`));
  });

  test("a repeater with a target is refused", () => {
    const { element, warn } = register(
      [],
      [{ key: "slides", type: "repeater", fields: [{ key: "heading", type: "text" }], cssTarget: ".x" }]
    );
    expect(element?.settings).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("cssTarget"));
  });
});

describe("other style field types with a css target and a css property", () => {
  const BOX = { key: "box", type: "color", cssTarget: ".box", cssProperty: "background-color" };

  test.each(["select", "number", "length", "color", "dimensions", "boxshadow", "textshadow", "gradient", "filter", "transform", "transition"])(
    "a %s field with a target and a property is kept",
    (type) => {
      const options = type === "select" ? { options: [{ value: "a", label: "A" }] } : {};
      const { kept, warn } = register([{ ...BOX, type, ...options, supportsDarkmode: true, hasHover: true }]);
      expect(kept).toEqual(["box"]);
      expect(warn).not.toHaveBeenCalled();
    }
  );

  test("a target without a property is refused", () => {
    const { kept, warn } = register([TONE, { key: "box", type: "color", cssTarget: ".box" }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "box": a cssTarget field needs a cssProperty'));
  });

  test("a property on a variable field is refused", () => {
    const { kept, warn } = register([TONE, { key: "other", type: "color", cssVariable: "--w-other", cssProperty: "color" }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "other": a cssVariable field cannot have a cssProperty'));
  });

  test.each([
    ["a custom property", "--x"],
    ["capital letters", "Color"],
    ["a colon", "color:red"],
    ["a space", "border radius"],
    ["an empty name", ""],
    ["a lone dash", "-"],
    ["a semicolon", "color;x"],
    ["a trailing dash", "color-"],
    ["a digit", "grid-2"],
    ["not a string", 5],
  ])("a property with %s is refused", (_case, property) => {
    const { kept, warn } = register([TONE, { ...BOX, cssProperty: property }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "box": the cssProperty'));
  });

  test.each(["color", "border-radius", "-webkit-text-stroke-color"])("the property %j is kept", (property) => {
    const { kept, warn } = register([{ ...BOX, cssProperty: property }]);
    expect(kept).toEqual(["box"]);
    expect(warn).not.toHaveBeenCalled();
  });

  test("a select with an options loader is refused", () => {
    const { kept, warn } = register([
      TONE,
      { ...BOX, key: "pick", type: "select", options: "file:o.ts;function:f", cssProperty: "text-align" },
    ]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("inline options"));
  });

  test("a hover variable on a target field is refused", () => {
    const { kept, warn } = register([TONE, { ...BOX, hoverCssVariable: "--w-box-hover" }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("hoverCssVariable"));
  });

  test("a content field with a property is refused", () => {
    const { element, warn } = register([], [{ key: "bad", type: "color", cssProperty: "color" }]);
    expect(element?.settings).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("a content field cannot have cssProperty"));
  });
});
