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
const STYLE: ElementSettingField[] = [
  {
    key: "tone",
    type: "color",
    cssVariable: "--box-tone",
    hoverCssVariable: "--box-tone-hover",
    supportsDarkmode: true,
  },
];
const NODES = [{ key: KEY, elementId: "test:box", fields: withHostSettings([], styleFields(STYLE)) }];

function css(viewports: Record<string, Record<string, StyleEntry>>): string {
  return pageCss(
    { viewports: Object.fromEntries(Object.entries(viewports).map(([id, entries]) => [id, { [KEY]: entries }])) },
    NODES
  );
}

describe("dark values", () => {
  test("a dark value goes under the dark class and inside the dark media query, guarded against .light", () => {
    expect(css({ desktop: { backgroundColor: { value: { default: "#ffffff", dark: "#000000" } } } })).toBe(
      `${RULE} { background-color: #ffffff; }\n` +
        `.dark ${RULE} { background-color: #000000; }\n` +
        `${DARK} {\n${GUARD} { background-color: #000000; }\n}`
    );
  });

  test("a dark value alone writes only the dark rules", () => {
    expect(css({ desktop: { backgroundColor: { value: { dark: "#000000" } } } })).toBe(
      `.dark ${RULE} { background-color: #000000; }\n${DARK} {\n${GUARD} { background-color: #000000; }\n}`
    );
  });

  test("the rules come in the order normal, dark, hover, dark hover", () => {
    expect(
      css({
        desktop: {
          backgroundColor: {
            value: { default: "#111111", dark: "#222222" },
            hoverValue: { default: "#333333", dark: "#444444" },
          },
        },
      })
    ).toBe(
      `${RULE} { background-color: #111111; }\n` +
        `.dark ${RULE} { background-color: #222222; }\n` +
        `${DARK} {\n${GUARD} { background-color: #222222; }\n}\n` +
        `${RULE}:hover { background-color: #333333; }\n` +
        `.dark ${RULE}:hover { background-color: #444444; }\n` +
        `${DARK} {\n${GUARD}:hover { background-color: #444444; }\n}`
    );
  });

  test("a dark box shadow with only a color keeps the other parts of the light shadow", () => {
    const text = css({
      desktop: {
        boxShadow: { value: { default: { x: 1, y: 2, blur: 3, color: "#000000" }, dark: { color: "#ffffff" } } },
      },
    });
    expect(text).toContain(`.dark ${RULE} { box-shadow: 1px 2px 3px 0px #ffffff; }`);
  });

  test("a dark rule on a narrower viewport is inside that viewport's media query", () => {
    expect(css({ mobile: { backgroundColor: { value: { dark: "#000000" } } } })).toBe(
      `@media (max-width: 767px) {\n.dark ${RULE} { background-color: #000000; }\n` +
        `${DARK} {\n${GUARD} { background-color: #000000; }\n}\n}`
    );
  });

  test("a narrower viewport's light value is also written under the dark rules when a wider viewport has a dark value", () => {
    expect(
      css({
        desktop: { backgroundColor: { value: { dark: "#000000" } } },
        mobile: { backgroundColor: { value: { default: "#ffffff" } } },
      })
    ).toBe(
      `.dark ${RULE} { background-color: #000000; }
${DARK} {
${GUARD} { background-color: #000000; }
}
` +
        `@media (max-width: 767px) {
${RULE} { background-color: #ffffff; }
` +
        `.dark ${RULE} { background-color: #ffffff; }
${DARK} {
${GUARD} { background-color: #ffffff; }
}
}`
    );
  });

  test("a narrower viewport's own dark value wins over its light value in the dark rules", () => {
    const text = css({
      desktop: { backgroundColor: { value: { dark: "#000000" } } },
      mobile: { backgroundColor: { value: { default: "#ffffff", dark: "#111111" } } },
    });
    expect(text).toContain(`.dark ${RULE} { background-color: #111111; }`);
    expect(text).not.toContain(`.dark ${RULE} { background-color: #ffffff; }`);
  });

  test("a narrower light value of a field with no wider dark value writes no dark rule", () => {
    expect(css({ mobile: { backgroundColor: { value: { default: "#ffffff" } } } })).toBe(
      `@media (max-width: 767px) {
${RULE} { background-color: #ffffff; }
}`
    );
  });

  test("a narrower light hover value is also written under the dark hover rules when a wider viewport has a dark hover value", () => {
    const text = css({
      desktop: { backgroundColor: { hoverValue: { dark: "#444444" } } },
      mobile: { backgroundColor: { hoverValue: { default: "#555555" } } },
    });
    expect(text).toContain(
      `@media (max-width: 767px) {
${RULE}:hover { background-color: #555555; }
` +
        `.dark ${RULE}:hover { background-color: #555555; }
` +
        `${DARK} {
${GUARD}:hover { background-color: #555555; }
}
}`
    );
  });

  test("a narrower light variable beats the wider dark variable, and its hover variable the wider dark hover variable", () => {
    const text = css({
      desktop: { tone: { value: { dark: "#222222" }, hoverValue: { dark: "#444444" } } },
      mobile: { tone: { value: { default: "#111111" }, hoverValue: { default: "#333333" } } },
    });
    expect(text).toContain(
      `@media (max-width: 767px) {
${RULE} { --box-tone: #111111; --box-tone-hover: #333333; }
` +
        `.dark ${RULE} { --box-tone: #111111; --box-tone-hover: #333333; }
` +
        `${DARK} {
${GUARD} { --box-tone: #111111; --box-tone-hover: #333333; }
}
}`
    );
  });

  test("a style field writes the dark value of its variable and of its hover variable in the dark rules", () => {
    expect(
      css({
        desktop: {
          tone: {
            value: { default: "#111111", dark: "#222222" },
            hoverValue: { default: "#333333", dark: "#444444" },
          },
        },
      })
    ).toBe(
      `${RULE} { --box-tone: #111111; --box-tone-hover: #333333; }\n` +
        `.dark ${RULE} { --box-tone: #222222; --box-tone-hover: #444444; }\n` +
        `${DARK} {\n${GUARD} { --box-tone: #222222; --box-tone-hover: #444444; }\n}`
    );
  });

  test("a dark variable that fails the color check writes nothing", () => {
    expect(css({ desktop: { tone: { value: { dark: "red; color: blue" } } } })).toBe("");
  });

  test("the builder CSS writes the dark rules in the canvas scope", () => {
    const text = builderCss(
      { viewports: { desktop: { [KEY]: { backgroundColor: { value: { dark: "#000000" } } } } } },
      NODES,
      0
    );
    expect(text).toBe(
      `@scope (.np-canvas) to ([data-builder-ui]) {\n:scope.dark ${RULE} { background-color: #000000; }\n` +
        `${DARK} {\n${GUARD} { background-color: #000000; }\n}\n}`
    );
  });

  test("the builder dark hover rule also applies to the hover preview class", () => {
    const text = builderCss(
      { viewports: { desktop: { [KEY]: { backgroundColor: { hoverValue: { dark: "#000000" } } } } } },
      NODES,
      0
    );
    expect(text).toContain(
      `:scope.dark ${RULE}:hover, :scope.dark ${RULE}.np-hover-preview { background-color: #000000; }`
    );
    expect(text).toContain(`${GUARD}:hover, ${GUARD}.np-hover-preview { background-color: #000000; }`);
  });
});
