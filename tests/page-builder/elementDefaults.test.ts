import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { containerSettings, containerStyleSettings } from "NextPress/page-builder/elements/container";
import { coreElementStyleSettings } from "NextPress/page-builder/elements/settings";
import { isHostKey } from "NextPress/page-builder/element-settings/styleSettings";
import type { ElementSettingField } from "NextPress/page-builder/element-settings/settingsTypes";

// The defaults of the style variables are set in the global stylesheet, or read with a fallback
// by the element stylesheet or the element sources.
const ELEMENT_DIR = path.join(process.cwd(), "nextpress/page-builder/elements");

function sourcesIn(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourcesIn(file);
    return /\.tsx?$/.test(entry.name) ? [readFileSync(file, "utf8")] : [];
  });
}

const STYLESHEETS = ["app/globals.css", "nextpress/styles/element-variables.css"].map((file) =>
  readFileSync(path.join(process.cwd(), file), "utf8")
);
const CSS = [...STYLESHEETS, ...sourcesIn(ELEMENT_DIR)].join("\n");

// A variable has a default when the stylesheet declares it, or an element reads it with a fallback.
function hasDefault(variable: string): boolean {
  return new RegExp(`${variable}\\s*:|var\\(${variable},`).test(CSS);
}

const STYLE_VARIABLES = Object.entries(coreElementStyleSettings).flatMap(([id, fields]) =>
  fields.flatMap((field: ElementSettingField) =>
    [field.cssVariable, field.hoverCssVariable]
      .flatMap((variable) => (variable === undefined ? [] : typeof variable === "string" ? [variable] : Object.values(variable)))
      .map((name) => [id, name])
  )
);

test.each(STYLE_VARIABLES)("the %s style variable %s has a default in the global stylesheet or in an element", (_id, variable) => {
  expect(hasDefault(variable)).toBe(true);
});

test("no core style field has a default of its own", () => {
  for (const fields of Object.values(coreElementStyleSettings)) {
    for (const field of fields) expect("default" in field).toBe(false);
  }
});

test("the container keeps its layout, width, tag and link as content, and has no width or min height of its own", () => {
  expect(containerSettings.map((field) => field.key)).toEqual(["layout", "contentWidth", "card", "htmlTag", "link", "newTab"]);
  const own = [...containerSettings, ...containerStyleSettings].map((field) => field.key);
  expect(own).not.toContain("width");
  expect(own).not.toContain("minHeight");
});

test("no core element declares a host key", () => {
  const ids = Object.values(coreElementStyleSettings).flat();
  expect(ids.filter((field) => isHostKey(field.key))).toEqual([]);
});

test("every core element with style settings registers them", async () => {
  const { CORE_PAGE_ELEMENTS } = await import("NextPress/page-builder/elements/corePageElements");
  for (const [id, fields] of Object.entries(coreElementStyleSettings)) {
    const element = CORE_PAGE_ELEMENTS.find((entry) => entry.name === id);
    expect(element?.styleSettings, id).toBe(fields);
  }
});
