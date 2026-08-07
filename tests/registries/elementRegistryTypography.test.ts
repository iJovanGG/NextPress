import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const PARTS = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "textTransform",
  "textDecoration",
  "lineHeight",
  "letterSpacing",
  "color",
  "textAlign",
  "wordSpacing",
  "textDecorationColor",
  "textDecorationThickness",
  "textUnderlineOffset",
  "textWrap",
  "whiteSpace",
  "wordBreak",
  "lineClamp",
];
const names = (prefix: string) => Object.fromEntries(PARTS.map((part) => [part, `--${prefix}-${part.toLowerCase()}`]));
const TONE = { key: "tone", type: "color", cssVariable: "--w-tone" };

beforeEach(() => {
  for (const element of nextpressRegistries.elements.values()) {
    nextpressRegistries.elements.unregisterAddon(element.owner);
  }
});
afterEach(() => vi.restoreAllMocks());

function register(styleSettings: unknown[]) {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  nextpressRegistries.elements.register(
    testAddon("widgets", { pageElements: [{ name: "slider", styleSettings } as never] })
  );
  const kept = nextpressRegistries.elements.get("widgets:slider")?.styleSettings?.map((field) => field.key);
  return { kept, warn };
}

describe("typography style fields", () => {
  test("a full variable object, with a full hover object, is kept", () => {
    const { kept, warn } = register([
      { key: "title", type: "typography", cssVariable: names("w"), hoverCssVariable: names("wh") },
    ]);
    expect(kept).toEqual(["title"]);
    expect(warn).not.toHaveBeenCalled();
  });

  test("a string variable is refused", () => {
    const { kept, warn } = register([TONE, { key: "title", type: "typography", cssVariable: "--w-title" }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "title": a typography field needs a variable'));
  });

  test("an object without every part is refused", () => {
    const partial: Record<string, string> = names("w");
    delete partial.fontSize;
    const { kept, warn } = register([{ key: "title", type: "typography", cssVariable: partial }]);
    expect(kept).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "title": a typography field needs a variable'));
  });

  test("a hover object without every part is refused", () => {
    const partial: Record<string, string> = names("wh");
    delete partial.fontSize;
    const { kept, warn } = register([
      { key: "title", type: "typography", cssVariable: names("w"), hoverCssVariable: partial },
    ]);
    expect(kept).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("hoverCssVariable has a different shape"));
  });

  test("an object on any other type is refused", () => {
    const { kept, warn } = register([TONE, { key: "other", type: "color", cssVariable: names("o") }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('setting "other": only a typography field'));
  });

  test("a name in the object that does not match the variable pattern is refused", () => {
    const { kept, warn } = register([
      { key: "title", type: "typography", cssVariable: { ...names("w"), color: "red; x: y" } },
    ]);
    expect(kept).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("must match"));
  });

  test("a name in the object that another field uses is refused", () => {
    const { kept, warn } = register([TONE, { key: "title", type: "typography", cssVariable: { ...names("w"), color: "--w-tone" } }]);
    expect(kept).toEqual(["tone"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('the variable "--w-tone" is used two times'));
  });

  test("a name used two times in one object is refused", () => {
    const { kept } = register([
      { key: "title", type: "typography", cssVariable: { ...names("w"), fontSize: "--w-color" } },
    ]);
    expect(kept).toEqual([]);
  });

  test.each(["dimensions", "boxshadow", "textshadow", "gradient", "filter", "transform", "transition"])(
    "a %s style field with one variable is kept",
    (type) => {
      const { kept, warn } = register([{ key: "v", type, cssVariable: "--w-v", supportsDarkmode: true }]);
      expect(kept).toEqual(["v"]);
      expect(warn).not.toHaveBeenCalled();
    }
  );
});
