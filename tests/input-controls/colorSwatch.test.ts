import { describe, expect, test } from "vitest";
import {
  colorAlpha,
  hexToHsv,
  hsvToHex,
  parseColor,
  swatchColor,
  withAlpha,
} from "NextPress/components/input-controls/colorSwatch";

describe("swatchColor", () => {
  test("keeps a six digit hex, and expands a short one", () => {
    expect(swatchColor("#0055FF")).toBe("#0055ff");
    expect(swatchColor("#05f")).toBe("#0055ff");
  });

  test("drops the alpha of a hex with alpha", () => {
    expect(swatchColor("#0055ff80")).toBe("#0055ff");
    expect(swatchColor("#05f8")).toBe("#0055ff");
  });

  test("turns rgb and rgba into hex, without the alpha", () => {
    expect(swatchColor("rgba(0, 0, 0, 0.6)")).toBe("#000000");
    expect(swatchColor("rgb(255, 128, 0)")).toBe("#ff8000");
    expect(swatchColor("rgb(100% 0% 0%)")).toBe("#ff0000");
  });

  test("turns hsl into hex", () => {
    expect(swatchColor("hsl(0, 100%, 50%)")).toBe("#ff0000");
    expect(swatchColor("hsla(120, 100%, 25%, 0.5)")).toBe("#008000");
  });

  test("gives black for an empty value, a color name or text that is not a color", () => {
    expect(swatchColor(undefined)).toBe("#000000");
    expect(swatchColor("")).toBe("#000000");
    expect(swatchColor("red")).toBe("#000000");
    expect(swatchColor("rgb(a, b, c)")).toBe("#000000");
  });
});

describe("parseColor", () => {
  test("reads hex with or without #, and tells if the text had an alpha", () => {
    expect(parseColor("ff0000")).toEqual({ hex: "#ff0000", alpha: 1, explicitAlpha: false });
    expect(parseColor("#f008")).toEqual({ hex: "#ff0000", alpha: 0.53, explicitAlpha: true });
    expect(parseColor("#ff000080")).toEqual({ hex: "#ff0000", alpha: 0.5, explicitAlpha: true });
  });

  test("reads the alpha of rgba and hsla, as a number or a percent", () => {
    expect(parseColor("rgba(0, 0, 0, 0.6)")).toEqual({ hex: "#000000", alpha: 0.6, explicitAlpha: true });
    expect(parseColor("rgb(0 0 0 / 40%)")).toEqual({ hex: "#000000", alpha: 0.4, explicitAlpha: true });
    expect(parseColor("hsla(0, 100%, 50%, 0.25)")).toEqual({ hex: "#ff0000", alpha: 0.25, explicitAlpha: true });
  });

  test("gives undefined for a color name, empty text or text that is not a color", () => {
    expect(parseColor("red")).toBeUndefined();
    expect(parseColor("")).toBeUndefined();
    expect(parseColor("#12")).toBeUndefined();
    expect(parseColor("rgba(a, b)")).toBeUndefined();
  });
});

describe("colorAlpha and withAlpha", () => {
  test("a color with no alpha is opaque", () => {
    expect(colorAlpha("#112233")).toBe(1);
    expect(colorAlpha(undefined)).toBe(1);
    expect(colorAlpha("rgba(0, 0, 0, 0.6)")).toBe(0.6);
  });

  test("an opaque color is stored as hex, and a see-through one as rgba", () => {
    expect(withAlpha("#FF8000", 1)).toBe("#ff8000");
    expect(withAlpha("#ff8000", 0.5)).toBe("rgba(255, 128, 0, 0.5)");
    expect(withAlpha("#000000", 0)).toBe("rgba(0, 0, 0, 0)");
    expect(withAlpha("#000000", 0.333)).toBe("rgba(0, 0, 0, 0.33)");
  });
});

describe("hexToHsv and hsvToHex", () => {
  test("go both ways for the primary colors, black and white", () => {
    for (const hex of ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#000000", "#ffffff", "#808080"]) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
  });

  test("give the hue, the saturation and the value", () => {
    expect(hexToHsv("#00ff00")).toEqual({ h: 120, s: 100, v: 100 });
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 });
    expect(hexToHsv("#ffffff")).toEqual({ h: 0, s: 0, v: 100 });
  });
});
