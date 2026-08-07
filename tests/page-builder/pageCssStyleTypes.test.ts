import { describe, expect, test } from "vitest";
import type { StyleEntry } from "NextPress/documents/styleMap";
import type { ElementSettingField } from "NextPress/page-builder/element-settings/settingsTypes";
import { pageCss } from "NextPress/page-builder/element-settings/pageCss";
import { styleFields, withHostSettings } from "NextPress/page-builder/element-settings/styleSettings";

const UUID = "0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
const KEY = `test:box-${UUID}`;
const RULE = `.np-${UUID}`;
const GUARD = `${RULE}:not(.light *)`;
const DARK = "@media (prefers-color-scheme: dark)";

function css(fields: ElementSettingField[], viewports: Record<string, Record<string, StyleEntry>>): string {
  return pageCss(
    { viewports: Object.fromEntries(Object.entries(viewports).map(([id, entries]) => [id, { [KEY]: entries }])) },
    [{ key: KEY, elementId: "test:box", fields: withHostSettings([], styleFields(fields)) }]
  );
}

const value = (raw: unknown): Record<string, StyleEntry> => ({ v: { value: { default: raw } } });

describe("style field types with one variable", () => {
  test.each([
    ["dimensions", { top: 1, right: 2, bottom: 3, left: 4, unit: "px" }, "1px 2px 3px 4px"],
    ["dimensions", { top: 5, unit: "rem" }, "5rem 0rem 0rem 0rem"],
    ["boxshadow", { x: 1, y: 2, blur: 3, spread: 4, color: "#000000" }, "1px 2px 3px 4px #000000"],
    ["textshadow", { x: 1, y: 2, blur: 3, color: "#000000" }, "1px 2px 3px #000000"],
    ["gradient", { from: "#000000", to: "#ffffff" }, "linear-gradient(180deg, #000000 0%, #ffffff 100%)"],
    ["filter", { blur: 2, brightness: 150 }, "blur(2px) brightness(150%)"],
    ["transform", { rotate: 45, scale: 2 }, "rotate(45deg) scale(2)"],
    ["transition", { property: "opacity", duration: 200 }, "opacity 200ms ease 0ms"],
  ])("a %s field writes one value into its variable", (type, raw, expected) => {
    const fields = [{ key: "v", type, cssVariable: "--box-v" }] as ElementSettingField[];
    expect(css(fields, { desktop: value(raw) })).toBe(`${RULE} { --box-v: ${expected}; }`);
  });

  test("a transform with an origin writes only the transform into its variable", () => {
    const fields = [{ key: "v", type: "transform", cssVariable: "--box-v" }] as ElementSettingField[];
    expect(css(fields, { desktop: value({ rotate: 10, origin: "top left" }) })).toBe(
      `${RULE} { --box-v: rotate(10deg); }`
    );
  });

  test("a value that fails its range writes nothing", () => {
    const fields = [{ key: "v", type: "boxshadow", cssVariable: "--box-v" }] as ElementSettingField[];
    expect(css(fields, { desktop: value({ x: 5000 }) })).toBe("");
  });

  test("a dimensions value with a unit the field does not allow writes nothing", () => {
    const fields = [{ key: "v", type: "dimensions", cssVariable: "--box-v", units: ["px"] }] as ElementSettingField[];
    expect(css(fields, { desktop: value({ top: 1, unit: "em" }) })).toBe("");
  });

  test("a dark box shadow with only a color keeps the light offsets and blur", () => {
    const fields = [
      { key: "v", type: "boxshadow", cssVariable: "--box-v", supportsDarkmode: true },
    ] as ElementSettingField[];
    expect(
      css(fields, {
        desktop: { v: { value: { default: { x: 1, y: 2, blur: 3, color: "#000000" }, dark: { color: "#ffffff" } } } },
      })
    ).toBe(
      `${RULE} { --box-v: 1px 2px 3px 0px #000000; }\n` +
        `.dark ${RULE} { --box-v: 1px 2px 3px 0px #ffffff; }\n` +
        `${DARK} {\n${GUARD} { --box-v: 1px 2px 3px 0px #ffffff; }\n}`
    );
  });

  test("a hover box shadow with only a color keeps the normal parts", () => {
    const fields = [
      { key: "v", type: "boxshadow", cssVariable: "--box-v", hoverCssVariable: "--box-v-hover" },
    ] as ElementSettingField[];
    expect(
      css(fields, {
        desktop: { v: { value: { default: { x: 1, color: "#000000" } }, hoverValue: { default: { color: "#ffffff" } } } },
      })
    ).toBe(`${RULE} { --box-v: 1px 0px 0px 0px #000000; --box-v-hover: 1px 0px 0px 0px #ffffff; }`);
  });
});

describe("typography style field", () => {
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
  const names = (suffix: string) => Object.fromEntries(PARTS.map((part) => [part, `--t-${part}${suffix}`]));
  const field = (extra: object = {}) =>
    [{ key: "title", type: "typography", cssVariable: names(""), ...extra }] as unknown as ElementSettingField[];

  test("writes one variable for each part that has a value", () => {
    expect(
      css(field(), {
        desktop: { title: { value: { default: { fontSize: 20, fontSizeUnit: "px", fontWeight: "700", lineClamp: 2 } } } },
      })
    ).toBe(`${RULE} { --t-fontSize: 20px; --t-fontWeight: 700; --t-lineClamp: 2; }`);
  });

  test("a part that fails its check writes no variable", () => {
    expect(css(field(), { desktop: { title: { value: { default: { color: "red; x: y", fontWeight: "700" } } } } })).toBe(
      `${RULE} { --t-fontWeight: 700; }`
    );
  });

  test("hover variables get the hover parts in the normal rule", () => {
    expect(
      css(field({ hoverCssVariable: names("-hover"), supportsDarkmode: true }), {
        desktop: {
          title: {
            value: { default: { color: "#111111" }, dark: { color: "#222222" } },
            hoverValue: { default: { color: "#333333" }, dark: { color: "#444444" } },
          },
        },
      })
    ).toBe(
      `${RULE} { --t-color: #111111; --t-color-hover: #333333; }\n` +
        `.dark ${RULE} { --t-color: #222222; --t-color-hover: #444444; }\n` +
        `${DARK} {\n${GUARD} { --t-color: #222222; --t-color-hover: #444444; }\n}`
    );
  });

  test("a dark value writes only the variables of its own parts", () => {
    expect(
      css(field({ supportsDarkmode: true }), {
        desktop: { title: { value: { default: { color: "#111111", fontWeight: "700" }, dark: { color: "#222222" } } } },
      })
    ).toBe(
      `${RULE} { --t-fontWeight: 700; --t-color: #111111; }\n` +
        `.dark ${RULE} { --t-color: #222222; }\n` +
        `${DARK} {\n${GUARD} { --t-color: #222222; }\n}`
    );
  });
});

describe("Advanced dark rules", () => {
  test.each([
    ["typography", { color: "#111111" }, { color: "#222222" }, "color: #111111;", "color: #222222;"],
    ["textShadow", { x: 1, color: "#111111" }, { color: "#222222" }, "1px 0px 0px #111111", "1px 0px 0px #222222"],
    ["textStrokeColor", "#111111", "#222222", "-webkit-text-stroke-color: #111111", "-webkit-text-stroke-color: #222222"],
    ["borderColor", "#111111", "#222222", "border-color: #111111", "border-color: #222222"],
    ["outlineColor", "#111111", "#222222", "outline-color: #111111", "outline-color: #222222"],
  ])("a dark %s value gets a dark rule that merges over the light value", (key, light, dark, lightText, darkText) => {
    const text = css([], { desktop: { [key]: { value: { default: light, dark } } } });
    const [normal, darkRule] = text.split("\n");
    expect(normal).toContain(lightText);
    expect(darkRule).toMatch(/^\.dark /);
    expect(darkRule).toContain(darkText);
  });

  test("a dark gradient takes the parts it leaves out from the light gradient", () => {
    const text = css([], {
      desktop: {
        backgroundType: { value: { default: "gradient" } },
        backgroundGradient: { value: { default: { from: "#000000", to: "#ffffff" }, dark: { to: "#eeeeee" } } },
      },
    });
    expect(text).toContain("linear-gradient(180deg, #000000 0%, #ffffff 100%)");
    expect(text).toContain(".dark");
    expect(text).toContain("linear-gradient(180deg, #000000 0%, #eeeeee 100%)");
  });
});
