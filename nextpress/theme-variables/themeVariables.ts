import type { TypographyValue } from "NextPress/components/input-controls/types";
import {
  COLOR_FIELDS,
  EXCLUDED_TYPOGRAPHY,
  TYPOGRAPHY_ELEMENTS,
  KEPT_COLORS_FIELD,
  colorFieldName,
  typographyDarkFieldName,
  typographyFieldName,
  type ColorField,
  type ElementTypography,
  type ThemeVariables,
} from "./variableFields";
import { readJsonValue, readStringValue } from "NextPress/components/input-controls/formValues";
import { isSafeColor, typographyDeclarations, typographyParts } from "NextPress/components/input-controls/typography";
import { COLOR_NAME } from "./colorDeclaration.mjs";
import { canvasScoped } from "NextPress/components/input-controls/canvasScope";
import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import { deleteSiteOptions, updateSiteOptions } from "NextPress/site-options/siteOptionsCache";

// A property with no value is not saved, so its default applies.
function withoutEmpty<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, part]) => part !== undefined && part !== null && part !== "")
  ) as T;
}

type Checked<T> = { value: T } | { error: string };

function readColor(formData: FormData, field: string, label: string): Checked<string | undefined> {
  const raw = readStringValue(formData, field);
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "") return { value: undefined };
  return isSafeColor(text) ? { value: text } : { error: `${label}: not a valid color` };
}

// The units belong to a size, so they have no part of their own.
const isUnit = (key: string) => key.endsWith("Unit");

function postedTypography(formData: FormData, key: string): TypographyValue {
  const raw = readJsonValue(formData, typographyFieldName(key));
  if (!raw || typeof raw !== "object") return {};

  const typography = withoutEmpty(raw as TypographyValue);
  for (const setting of EXCLUDED_TYPOGRAPHY) delete typography[setting];
  return typography;
}

function readElement(formData: FormData, key: string, label: string): Checked<ElementTypography | undefined> {
  const typography = postedTypography(formData, key);

  const parts = typographyParts(typography);
  const rejected = Object.keys(typography).find((part) => !isUnit(part) && !(part in parts));
  if (rejected) return { error: `${label}: ${rejected} is not valid` };

  const dark = readColor(formData, typographyDarkFieldName(key), `${label}, dark color`);
  if ("error" in dark) return dark;

  const element = withoutEmpty({ ...typography, colorDark: dark.value });
  const isEmpty = Object.keys(element).length === 0;
  return { value: isEmpty ? undefined : element };
}

// The stored colors with no field stay as they are, so a deactivated addon does not lose its colors.
// A name must be stored already, so the form cannot add a new color name.
function keptColors(
  formData: FormData,
  fieldNames: Set<string>,
  stored: Record<string, string>
): Checked<Record<string, string>> {
  const kept: Record<string, string> = {};

  for (const entry of formData.getAll(KEPT_COLORS_FIELD)) {
    const name = typeof entry === "string" ? entry : "";
    if (fieldNames.has(name)) continue;
    if (!COLOR_NAME.test(name)) return { error: `${name}: not a valid color name` };
    if (!Object.hasOwn(stored, name)) return { error: `${name}: not a saved color` };

    const color = readColor(formData, colorFieldName(name), name);
    if ("error" in color) return color;
    if (color.value) kept[name] = color.value;
  }

  return { value: kept };
}

export function readThemeVariables(
  formData: FormData,
  addonColors: readonly ColorField[] = [],
  storedColors: Record<string, string> = {}
): Checked<ThemeVariables> {
  const variables: ThemeVariables = { colors: {}, typography: {} };
  const fields = [...COLOR_FIELDS, ...addonColors];

  for (const { name, label } of fields) {
    const color = readColor(formData, colorFieldName(name), label);
    if ("error" in color) return color;
    if (color.value) variables.colors[name] = color.value;
  }

  const kept = keptColors(formData, new Set(fields.map(({ name }) => name)), storedColors);
  if ("error" in kept) return kept;
  Object.assign(variables.colors, kept.value);

  for (const { key, label } of TYPOGRAPHY_ELEMENTS) {
    const element = readElement(formData, key, label);
    if ("error" in element) return element;
    if (element.value) variables.typography[key] = element.value;
  }

  return { value: variables };
}

// The same selectors as the site's dark variant: a .dark class, or the system setting without a .light class.
function darkColorRules(selector: string, color: string): string {
  return (
    `${selector}:is(.dark,.dark *){color:${color}}` +
    `@media (prefers-color-scheme:dark){${selector}:is(:not(.light,.light *)){color:${color}}}`
  );
}

function typographyRule(selector: string, { colorDark, ...typography }: ElementTypography): string {
  const declarations = typographyDeclarations(typography).map(([property, value]) => `${property}:${value}`);
  const rule = declarations.length > 0 ? `${selector}{${declarations.join(";")}}` : "";
  return colorDark ? rule + darkColorRules(selector, colorDark) : rule;
}

// A :root rule for the colors, and a rule for each saved typography selector. Empty when nothing is saved.
export function themeVariablesCss({ colors, typography }: ThemeVariables): string {
  const colorLines = Object.entries(colors).map(([name, value]) => `--color-${name}:${value}`);
  const colorRule = colorLines.length > 0 ? `:root{${colorLines.join(";")}}` : "";

  const typographyRules = TYPOGRAPHY_ELEMENTS.filter(({ key }) => typography[key])
    .map(({ key, selector }) => typographyRule(selector, typography[key]))
    .join("");
  // In the base layer, so a class on an element still wins. It comes after the theme's own base rules.
  const typographyLayer = typographyRules === "" ? "" : `@layer base{${typographyRules}}`;

  return colorRule + typographyLayer;
}

// A :root rule would reach the cpanel around the canvas, so the variables sit on the canvas box.
export function canvasVariablesCss(css: string): string {
  return canvasScoped(css.replace(/^:root/, ":scope"));
}

export async function storeThemeVariables(variables: ThemeVariables): Promise<void> {
  const css = themeVariablesCss(variables);
  if (css === "") {
    await deleteSiteOptions([SiteOptionKeys.ThemeVariables, SiteOptionKeys.ThemeVariablesCss]);
    return;
  }
  await updateSiteOptions([
    { key: SiteOptionKeys.ThemeVariables, value: variables },
    { key: SiteOptionKeys.ThemeVariablesCss, value: css },
  ]);
}
