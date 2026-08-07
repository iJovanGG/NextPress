import { describe, expect, test } from "vitest";
import type { StyleEntry } from "NextPress/documents/styleMap";
import type { ElementSettingField } from "NextPress/page-builder/element-settings/settingsTypes";
import { builderCss, pageCss } from "NextPress/page-builder/element-settings/pageCss";
import { styleFields, withHostSettings } from "NextPress/page-builder/element-settings/styleSettings";

const UUID = "0b5d6c0e-3f7a-4c41-9a51-2f8e1c7d9a10";
const KEY = `test:box-${UUID}`;
const RULE = `.np-${UUID}`;
const GUARD = `${RULE}:not(.light *)`;
const DARK = "@media (prefers-color-scheme: dark)";

function nodes(fields: ElementSettingField[]) {
  return [{ key: KEY, elementId: "test:box", fields: withHostSettings([], styleFields(fields)) }];
}

function styles(viewports: Record<string, Record<string, StyleEntry>>) {
  return { viewports: Object.fromEntries(Object.entries(viewports).map(([id, entries]) => [id, { [KEY]: entries }])) };
}

function css(fields: ElementSettingField[], viewports: Record<string, Record<string, StyleEntry>>): string {
  return pageCss(styles(viewports), nodes(fields));
}

const field = (extra: object = {}) =>
  [{ key: "title", type: "typography", cssTarget: ".title", ...extra }] as unknown as ElementSettingField[];

describe("typography field with a css target", () => {
  test("writes each part that has a value as a property on the target", () => {
    expect(
      css(field(), {
        desktop: { title: { value: { default: { fontSize: 20, fontSizeUnit: "px", fontWeight: "700" } } } },
      })
    ).toBe(`${RULE} .title { font-size: 20px; font-weight: 700; }`);
  });

  test("a line clamp writes the same declarations as the Advanced typography", () => {
    expect(css(field(), { desktop: { title: { value: { default: { lineClamp: 2 } } } } })).toBe(
      `${RULE} .title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }`
    );
  });

  test("a part that fails its check writes nothing", () => {
    expect(css(field(), { desktop: { title: { value: { default: { color: "red; x: y", fontWeight: "700" } } } } })).toBe(
      `${RULE} .title { font-weight: 700; }`
    );
  });

  test("writes no variable and no rule on the element itself", () => {
    expect(css(field(), { desktop: { title: { value: { default: { fontWeight: "700" } } } } })).not.toContain("--");
  });

  test("a narrower viewport writes only its own parts, in its media query", () => {
    expect(
      css(field(), {
        desktop: { title: { value: { default: { color: "#111111", fontWeight: "700" } } } },
        tablet: { title: { value: { default: { color: "#222222" } } } },
      })
    ).toBe(
      `${RULE} .title { font-weight: 700; color: #111111; }\n` +
        `@media (max-width: 1024px) {\n${RULE} .title { color: #222222; }\n}`
    );
  });

  test("a dark value writes only its own parts, under the dark selectors", () => {
    expect(
      css(field({ supportsDarkmode: true }), {
        desktop: { title: { value: { default: { color: "#111111", fontWeight: "700" }, dark: { color: "#222222" } } } },
      })
    ).toBe(
      `${RULE} .title { font-weight: 700; color: #111111; }\n` +
        `.dark ${RULE} .title { color: #222222; }\n` +
        `${DARK} {\n${GUARD} .title { color: #222222; }\n}`
    );
  });

  test("a hover value is written on the target's hover, with its dark rules", () => {
    expect(
      css(field({ hasHover: true, supportsDarkmode: true }), {
        desktop: {
          title: {
            value: { default: { color: "#111111" } },
            hoverValue: { default: { color: "#333333" }, dark: { color: "#444444" } },
          },
        },
      })
    ).toBe(
      `${RULE} .title { color: #111111; }\n` +
        `${RULE} .title:hover { color: #333333; }\n` +
        `.dark ${RULE} .title:hover { color: #444444; }\n` +
        `${DARK} {\n${GUARD} .title:hover { color: #444444; }\n}`
    );
  });

  test("a hover value is ignored without hasHover", () => {
    expect(
      css(field(), {
        desktop: { title: { value: { default: { color: "#111111" } }, hoverValue: { default: { color: "#333333" } } } },
      })
    ).toBe(`${RULE} .title { color: #111111; }`);
  });

  test("the canvas shows the hover of the target on the element in hover mode", () => {
    const result = builderCss(
      styles({ desktop: { title: { value: { default: { color: "#111111" } }, hoverValue: { default: { color: "#333333" } } } } }),
      nodes(field({ hasHover: true })),
      0
    );
    expect(result).toContain(`${RULE} .title:hover, ${RULE}.np-hover-preview .title { color: #333333; }`);
  });

  test("fields with the same target share one rule", () => {
    const fields = [
      { key: "title", type: "typography", cssTarget: ".title" },
      { key: "other", type: "typography", cssTarget: ".title" },
    ] as unknown as ElementSettingField[];
    expect(
      css(fields, {
        desktop: {
          title: { value: { default: { fontWeight: "700" } } },
          other: { value: { default: { color: "#111111" } } },
        },
      })
    ).toBe(`${RULE} .title { font-weight: 700; color: #111111; }`);
  });

  test("two targets give two rules", () => {
    const fields = [
      { key: "title", type: "typography", cssTarget: ".title" },
      { key: "lead", type: "typography", cssTarget: ".lead > p" },
    ] as unknown as ElementSettingField[];
    expect(
      css(fields, {
        desktop: {
          title: { value: { default: { fontWeight: "700" } } },
          lead: { value: { default: { color: "#111111" } } },
        },
      })
    ).toBe(`${RULE} .title { font-weight: 700; }\n${RULE} .lead > p { color: #111111; }`);
  });
});

describe("other field types with a css target and a css property", () => {
  const typed = (type: string, cssProperty: string, extra: object = {}) =>
    [{ key: "v", type, cssTarget: ".box", cssProperty, ...extra }] as unknown as ElementSettingField[];

  test.each([
    ["color", "background-color", "#112233", "#112233"],
    ["number", "opacity", 0.5, "0.5"],
    ["length", "max-width", { size: 20, unit: "rem" }, "20rem"],
    ["dimensions", "padding", { top: 1, right: 2, bottom: 3, left: 4, unit: "px" }, "1px 2px 3px 4px"],
    ["dimensions", "border-radius", { top: 5, unit: "rem" }, "5rem 0rem 0rem 0rem"],
    ["boxshadow", "box-shadow", { x: 1, y: 2, blur: 3, spread: 4, color: "#000000" }, "1px 2px 3px 4px #000000"],
    ["textshadow", "text-shadow", { x: 1, y: 2, blur: 3, color: "#000000" }, "1px 2px 3px #000000"],
    ["gradient", "background-image", { from: "#000000", to: "#ffffff" }, "linear-gradient(180deg, #000000 0%, #ffffff 100%)"],
    ["filter", "backdrop-filter", { blur: 2, brightness: 150 }, "blur(2px) brightness(150%)"],
    ["transform", "transform", { rotate: 45, scale: 2 }, "rotate(45deg) scale(2)"],
    ["transition", "transition", { property: "opacity", duration: 200 }, "opacity 200ms ease 0ms"],
  ])("a %s field writes %s on the target", (type, property, raw, expected) => {
    expect(css(typed(type, property), { desktop: { v: { value: { default: raw } } } })).toBe(
      `${RULE} .box { ${property}: ${expected}; }`
    );
  });

  test("a select value writes into its css property", () => {
    const fields = typed("select", "text-align", { options: [{ value: "left", label: "Left" }] });
    expect(css(fields, { desktop: { v: { value: { default: "left" } } } })).toBe(`${RULE} .box { text-align: left; }`);
  });

  test("a select value that is not an option writes nothing", () => {
    const fields = typed("select", "text-align", { options: [{ value: "left", label: "Left" }] });
    expect(css(fields, { desktop: { v: { value: { default: "right" } } } })).toBe("");
  });

  test("a value that fails its range writes nothing", () => {
    expect(css(typed("boxshadow", "box-shadow"), { desktop: { v: { value: { default: { x: 5000 } } } } })).toBe("");
  });

  test("a dark box shadow with only a color keeps the light offsets and blur", () => {
    expect(
      css(typed("boxshadow", "box-shadow", { supportsDarkmode: true }), {
        desktop: {
          v: { value: { default: { x: 1, y: 2, blur: 3, color: "#000000" }, dark: { color: "#ffffff" } } },
        },
      })
    ).toBe(
      `${RULE} .box { box-shadow: 1px 2px 3px 0px #000000; }\n` +
        `.dark ${RULE} .box { box-shadow: 1px 2px 3px 0px #ffffff; }\n` +
        `${DARK} {\n${GUARD} .box { box-shadow: 1px 2px 3px 0px #ffffff; }\n}`
    );
  });

  test("a hover box shadow with only a color keeps the normal parts", () => {
    expect(
      css(typed("boxshadow", "box-shadow", { hasHover: true }), {
        desktop: {
          v: { value: { default: { x: 1, color: "#000000" } }, hoverValue: { default: { color: "#ffffff" } } },
        },
      })
    ).toBe(
      `${RULE} .box { box-shadow: 1px 0px 0px 0px #000000; }\n` +
        `${RULE} .box:hover { box-shadow: 1px 0px 0px 0px #ffffff; }`
    );
  });

  test("a narrower viewport keeps the parts of a transform that it does not change", () => {
    expect(
      css(typed("transform", "transform"), {
        desktop: { v: { value: { default: { rotate: 10, scale: 2 } } } },
        tablet: { v: { value: { default: { rotate: 20 } } } },
      })
    ).toBe(
      `${RULE} .box { transform: rotate(10deg) scale(2); }\n` +
        `@media (max-width: 1024px) {\n${RULE} .box { transform: rotate(20deg) scale(2); }\n}`
    );
  });

  test("a typography field and a color field with the same target share one rule", () => {
    const fields = [
      { key: "title", type: "typography", cssTarget: ".box" },
      { key: "v", type: "color", cssTarget: ".box", cssProperty: "background-color" },
    ] as unknown as ElementSettingField[];
    expect(
      css(fields, {
        desktop: {
          title: { value: { default: { fontWeight: "700" } } },
          v: { value: { default: "#112233" } },
        },
      })
    ).toBe(`${RULE} .box { font-weight: 700; background-color: #112233; }`);
  });
});
