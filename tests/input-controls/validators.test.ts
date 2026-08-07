import { describe, expect, test } from "vitest";
import type { SettingField } from "NextPress/page-builder/element-settings/settingsTypes";
import { validateControlValue } from "NextPress/components/input-controls/validators";

// A test declares only the constraints it exercises, so the literal is never a
// complete member of the union -- and `Partial<SettingField>` would not help,
// since it distributes and checks a select's keys against a text field. Widened
// in one place so no test carries a cast of its own.
const field = (declared: { type: string; key: string } & Record<string, unknown>) =>
  declared as unknown as SettingField;

describe("select", () => {
  const select = field({
    key: "s",
    type: "select",
    options: [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
    ],
  });

  test("accepts a declared option", () => {
    expect(validateControlValue(select, "a")).toBeUndefined();
  });

  test("rejects an undeclared one", () => {
    expect(validateControlValue(select, "zzz")).toBeDefined();
  });

  test("treats empty as unset", () => {
    expect(validateControlValue(select, "")).toBeUndefined();
  });

  test("checks every member of a multiple", () => {
    const multiple = field({ ...select, multiple: true });

    expect(validateControlValue(multiple, ["a", "b"])).toBeUndefined();
    expect(validateControlValue(multiple, ["a", "nope"])).toBeDefined();
  });

  // A loader's options are only known after an await, which a synchronous
  // validator has no way to reach.
  test("accepts anything when options name a remote loader", () => {
    const remote = field({
      key: "s",
      type: "select",
      options: "file:opts.mjs;function:load",
    });

    expect(validateControlValue(remote, "whatever")).toBeUndefined();
  });
});

describe("dimensions", () => {
  const dimensions = field({
    key: "d",
    type: "dimensions",
    min: 0,
    max: 100,
    units: ["px", "%"],
  });

  test("accepts a declared unit and an in-range side", () => {
    expect(validateControlValue(dimensions, { top: 10, unit: "px" })).toBeUndefined();
  });

  test("rejects an undeclared unit", () => {
    expect(validateControlValue(dimensions, { top: 10, unit: "rem" })).toBeDefined();
  });

  test("rejects a side outside the declared range", () => {
    expect(validateControlValue(dimensions, { top: 500 })).toBeDefined();
    expect(validateControlValue(dimensions, { left: -5 })).toBeDefined();
  });

  // The case a crafted payload would use: the control can only emit numbers.
  test("rejects a string smuggled into a side", () => {
    expect(validateControlValue(dimensions, { top: "10; color:red" })).toBeDefined();
  });

  test("rejects anything that is not an object", () => {
    expect(validateControlValue(dimensions, "nope")).toBeDefined();
    expect(validateControlValue(dimensions, [1, 2])).toBeDefined();
  });

  test("falls back to the control's own units when none are declared", () => {
    const loose = field({ key: "d", type: "dimensions" });

    expect(validateControlValue(loose, { unit: "vh" })).toBeUndefined();
    expect(validateControlValue(loose, { unit: "vmin" })).toBeDefined();
  });
});

describe("length", () => {
  const length = field({ key: "l", type: "length", min: 0, max: 100 });

  test("accepts a size with a unit in range", () => {
    expect(validateControlValue(length, { size: 10, unit: "vw" })).toBeUndefined();
  });

  test("rejects a size outside the range", () => {
    expect(validateControlValue(length, { size: 101, unit: "px" })).toBeDefined();
    expect(validateControlValue(length, { size: -1, unit: "px" })).toBeDefined();
  });

  test("rejects a unit that is not declared, or no unit", () => {
    const pxOnly = field({ key: "l", type: "length", units: ["px"] });
    expect(validateControlValue(pxOnly, { size: 1, unit: "%" })).toBeDefined();
    expect(validateControlValue(length, { size: 1 })).toBeDefined();
  });

  test("rejects a size that is not a number", () => {
    expect(validateControlValue(length, { size: "10px", unit: "px" })).toBeDefined();
  });

  test("accepts auto only when the field allows it", () => {
    expect(validateControlValue(length, "auto")).toBeDefined();
    expect(
      validateControlValue(field({ key: "l", type: "length", allowAuto: true }), "auto")
    ).toBeUndefined();
  });
});

describe("typography", () => {
  const typography = field({ key: "t", type: "typography" });

  test("accepts a valid value", () => {
    expect(
      validateControlValue(typography, { fontSize: 16, fontSizeUnit: "px" })
    ).toBeUndefined();
  });

  test("rejects an unknown unit", () => {
    expect(validateControlValue(typography, { fontSizeUnit: "parsecs" })).toBeDefined();
  });

  test("rejects a non-numeric measure", () => {
    expect(validateControlValue(typography, { fontSize: "16px" })).toBeDefined();
  });

  test("rejects anything that is not an object", () => {
    expect(validateControlValue(typography, 42)).toBeDefined();
  });
});

// Their controls cannot produce an invalid value, and richtext is constrained
// by its allow-list on save instead.
describe("types with no validator", () => {
  test.each(["boolean", "color", "richtext"])("%s accepts its value", (type) => {
    expect(validateControlValue(field({ key: "x", type }), true)).toBeUndefined();
  });

});

describe("multiselect", () => {
  const multiselect = field({ key: "m", type: "multiselect" });

  test("accepts a list of options", () => {
    expect(validateControlValue(multiselect, [{ value: "1", label: "News" }])).toBeUndefined();
  });

  test("rejects anything else", () => {
    expect(validateControlValue(multiselect, ["1"])).toBeDefined();
    expect(validateControlValue(multiselect, { value: "1", label: "News" })).toBeDefined();
  });
});

describe("searchselect", () => {
  const searchselect = field({ key: "p", type: "searchselect" });

  test("accepts an option value", () => {
    expect(validateControlValue(searchselect, "1")).toBeUndefined();
  });

  test("treats empty as unset", () => {
    expect(validateControlValue(searchselect, undefined)).toBeUndefined();
    expect(validateControlValue(searchselect, "")).toBeUndefined();
  });

  test("rejects anything else", () => {
    expect(validateControlValue(searchselect, 1)).toBeDefined();
    expect(validateControlValue(searchselect, { value: "1", label: "Home" })).toBeDefined();
  });
});

describe("radio", () => {
  const radio = field({ key: "r", type: "radio", options: [{ value: "a", label: "A" }] });

  test("accepts one of the options and rejects another value", () => {
    expect(validateControlValue(radio, "a")).toBeUndefined();
    expect(validateControlValue(radio, "z")).toBe("Not one of the allowed options");
  });
});

describe("toggles", () => {
  const toggles = field({ key: "t", type: "toggles", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] });

  test("accepts a list of options", () => {
    expect(validateControlValue(toggles, ["b", "a"])).toBeUndefined();
  });

  test("rejects another value, a repeat and a value that is not a list", () => {
    expect(validateControlValue(toggles, ["z"])).toBe("Not one of the allowed options");
    expect(validateControlValue(toggles, ["a", "a"])).toBe("An option is listed twice");
    expect(validateControlValue(toggles, "a")).toBe("Must be a list");
  });
});

describe("css", () => {
  const css = field({ key: "c", type: "css", maxLength: 40 });

  test("accepts balanced rules and at-rules", () => {
    expect(validateControlValue(css, "this { color: red; }")).toBeUndefined();
    expect(validateControlValue(css, "@media print { a { b: c } }")).toBeUndefined();
  });

  test("names the problem with CSS that could leak into other rules", () => {
    expect(validateControlValue(css, "this { color: red;")).toBe("A { is not closed");
    expect(validateControlValue(css, "color: red;")).toMatch(/inside a rule/);
  });

  test("checks the length", () => {
    expect(validateControlValue(css, `this { color: ${"x".repeat(40)}; }`)).toMatch(/at most 40/);
  });

  test("with a scope keyword, each top-level selector must begin with it", () => {
    const scoped = field({ key: "c", type: "css", scopeKeyword: "this" });

    expect(validateControlValue(scoped, "this:hover, this > p { color: red; }")).toBeUndefined();
    expect(validateControlValue(scoped, "this, body { color: red; }")).toBe(
      "Each selector must begin with this, for example: this:hover { }"
    );
    expect(validateControlValue(scoped, "@media print { body { color: red; } }")).toBeDefined();
    expect(validateControlValue(css, "body { color: red; }")).toBeUndefined();
  });
});

describe("gallery", () => {
  const gallery = field({ key: "g", type: "gallery" });

  const item = (mediaId: number) => ({ mediaId, sizes: { full: { key: `a/${mediaId}.jpg` } } });

  test("rejects a value that is not a list", () => {
    expect(validateControlValue(gallery, item(1))).toBeDefined();
  });

  test("rejects an item failing the file picker shape check", () => {
    expect(validateControlValue(gallery, [{ sizes: { full: { key: "a/1.jpg" } } }])).toBeDefined();
  });

  test("rejects the same media id listed twice", () => {
    expect(validateControlValue(gallery, [item(1), item(1)])).toBeDefined();
  });

  test("accepts a list of distinct, well-shaped items", () => {
    expect(validateControlValue(gallery, [item(1), item(2)])).toBeUndefined();
  });

  test("rejects a count below minItems", () => {
    const limited = field({ key: "g", type: "gallery", minItems: 2 });
    expect(validateControlValue(limited, [item(1)])).toBeDefined();
  });

  test("rejects a count above maxItems", () => {
    const limited = field({ key: "g", type: "gallery", maxItems: 1 });
    expect(validateControlValue(limited, [item(1), item(2)])).toBeDefined();
  });

  test("an empty value bypasses minItems: the field is never required by a minimum alone", () => {
    const limited = field({ key: "g", type: "gallery", minItems: 2 });
    expect(validateControlValue(limited, undefined)).toBeUndefined();
  });
});

describe("icon", () => {
  const icon = field({ key: "i", type: "icon" });
  const value = { name: "academic-cap", width: 24, height: 24, color: "" };

  test("accepts a full value, and a name that is not in the library", () => {
    expect(validateControlValue(icon, value)).toBeUndefined();
    expect(validateControlValue(icon, { ...value, name: "no-such-icon" })).toBeUndefined();
  });

  test("rejects a size that is not a whole number of 1 or more", () => {
    expect(validateControlValue(icon, { ...value, width: 0 })).toBeDefined();
    expect(validateControlValue(icon, { ...value, height: 1.5 })).toBeDefined();
  });

  test("is checked inside a repeater item", () => {
    const list = field({ key: "features", type: "repeater", fields: [{ key: "icon", type: "icon" }] });

    expect(validateControlValue(list, [{ icon: value }])).toBeUndefined();
    expect(validateControlValue(list, [{ icon: { ...value, width: -1 } }])).toContain("Width must be");
  });
});

describe("repeater", () => {
  const repeater = field({
    key: "slides",
    type: "repeater",
    fields: [{ key: "heading", type: "text" }],
  });

  test("treats an empty value as unset", () => {
    expect(validateControlValue(repeater, undefined)).toBeUndefined();
  });

  test("rejects a value that is not a list", () => {
    expect(validateControlValue(repeater, { heading: "a" })).toBeDefined();
  });

  test("rejects an item that is not a plain object", () => {
    expect(validateControlValue(repeater, ["a"])).toBeDefined();
  });

  test("rejects an item with a key that is not a declared sub-field", () => {
    expect(validateControlValue(repeater, [{ heading: "a", extra: 1 }])).toBeDefined();
  });

  test("accepts a list of items with declared keys only, including an empty item", () => {
    expect(validateControlValue(repeater, [{ heading: "a" }, {}])).toBeUndefined();
  });

  test("rejects a non-empty list below minItems", () => {
    const limited = field({ ...repeater, minItems: 2 });
    expect(validateControlValue(limited, [{ heading: "a" }])).toBeDefined();
  });

  test("rejects a list above maxItems", () => {
    const limited = field({ ...repeater, maxItems: 1 });
    expect(
      validateControlValue(limited, [{ heading: "a" }, { heading: "b" }])
    ).toBeDefined();
  });

  test("an empty list bypasses minItems: the field is never required by a minimum alone", () => {
    const limited = field({ ...repeater, minItems: 2 });
    expect(validateControlValue(limited, [])).toBeUndefined();
  });

  test("names the item title and the sub-field label in a sub-field error", () => {
    const withLabel = field({
      key: "slides",
      type: "repeater",
      itemTitle: "Slide",
      fields: [{ key: "heading", type: "text", label: "Heading", maxLength: 3 }],
    });

    expect(
      validateControlValue(withLabel, [{ heading: "ok" }, { heading: "toolong" }])
    ).toBe("Slide 2: Heading: Must be at most 3 characters");
  });

  test("uses the same item title as the panel, with placeholders", () => {
    const withTemplate = field({
      key: "slides",
      type: "repeater",
      itemTitle: "Slide {name}",
      fields: [
        { key: "name", type: "text", label: "Name" },
        { key: "count", type: "number", label: "Count", max: 3 },
      ],
    });

    expect(validateControlValue(withTemplate, [{ name: "Intro", count: 9 }])).toBe(
      "Slide Intro: Count: Must be at most 3"
    );
  });
});

describe("attributes", () => {
  const attributes = field({ key: "a", type: "attributes", maxLength: 500 });

  test("accepts allowed names and blank lines", () => {
    expect(validateControlValue(attributes, "data-track|hero\n\naria-label|Main\nhidden")).toBeUndefined();
  });

  test.each([
    ["id|hero", "Line 1: use the CSS ID field for id"],
    ["data-x|1\nCLASS|big", "Line 2: use the CSS Classes field for class"],
    ["onclick|alert(1)", "Line 1: event attributes (on...) are not allowed"],
    ["style|color:red", "Line 1: use Custom CSS for style"],
    ["key|x", "Line 1: key is reserved"],
    ["data-element-id|x", "Line 1: data-element-id is reserved"],
    ["data-selected|x", "Line 1: data-selected is reserved"],
    ["bad name|x", "Line 1: bad name is not a valid attribute name"],
  ])("names the line that is left out: %j", (value, message) => {
    expect(validateControlValue(attributes, value)).toBe(message);
  });

  test("allows at most 20 attributes", () => {
    const lines = Array.from({ length: 21 }, (_, index) => `data-a${index}|x`).join("\n");
    expect(validateControlValue(field({ key: "a", type: "attributes" }), lines)).toBe(
      "Line 21: at most 20 attributes"
    );
  });
});

describe("svg", () => {
  const svg = field({ key: "code", type: "svg", maxLength: 100 });

  test("accepts one svg element", () => {
    expect(validateControlValue(svg, '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>')).toBeUndefined();
  });

  test("accepts an empty value", () => {
    expect(validateControlValue(svg, "")).toBeUndefined();
  });

  test.each([
    ["markup that is not svg", "<div>hi</div>"],
    ["two svg elements", "<svg></svg><svg></svg>"],
    ["text around the svg", "x<svg></svg>"],
  ])("rejects %s", (_name, value) => {
    expect(validateControlValue(svg, value)).toBeDefined();
  });

  test("rejects code over the length limit", () => {
    expect(validateControlValue(svg, `<svg>${"a".repeat(100)}</svg>`)).toBeDefined();
  });
});

describe("icon stroke width", () => {
  const icon = field({ key: "i", type: "icon" });
  const value = { name: "academic-cap", width: 24, height: 24, color: "" };

  test("it is optional and must be a number above 0", () => {
    expect(validateControlValue(icon, { ...value, strokeWidth: 2 })).toBeUndefined();
    expect(validateControlValue(icon, { ...value, strokeWidth: 0 })).toContain("Stroke width must be");
    expect(validateControlValue(icon, { ...value, strokeWidth: "2" })).toContain("Stroke width must be");
  });
});
