import type { CSSProperties } from "react";
import { kebabCase } from "NextPress/helpers/text";
import type { TypographySetting, TypographyValue } from "./types";
import { TYPOGRAPHY_UNITS } from "./validators";

// Curated stacks only: every one of these resolves without a network request, so
// a page renders the same in the Docker image as it does locally. `custom` is
// the escape hatch -- see sanitizeFontFamily below for why it is not raw input.
export const FONT_FAMILIES = [
  { value: "", label: "Default (inherit)", stack: "" },
  { value: "system", label: "System UI", stack: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { value: "serif", label: "Serif", stack: "ui-serif, Georgia, Cambria, 'Times New Roman', serif" },
  { value: "mono", label: "Monospace", stack: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
  { value: "georgia", label: "Georgia", stack: "Georgia, 'Times New Roman', serif" },
  { value: "helvetica", label: "Helvetica", stack: "'Helvetica Neue', Helvetica, Arial, sans-serif" },
  { value: "arial", label: "Arial", stack: "Arial, 'Helvetica Neue', sans-serif" },
  { value: "times", label: "Times New Roman", stack: "'Times New Roman', Times, serif" },
  { value: "courier", label: "Courier New", stack: "'Courier New', Courier, monospace" },
  { value: "custom", label: "Custom…", stack: "" },
] as const;

export const FONT_WEIGHTS = [
  { value: "", label: "Default" },
  { value: "300", label: "300 Light" },
  { value: "400", label: "400 Normal" },
  { value: "500", label: "500 Medium" },
  { value: "600", label: "600 Semibold" },
  { value: "700", label: "700 Bold" },
  { value: "800", label: "800 Extrabold" },
] as const;

export const TEXT_TRANSFORMS = [
  { value: "", label: "Default" },
  { value: "none", label: "None" },
  { value: "uppercase", label: "Uppercase" },
  { value: "lowercase", label: "Lowercase" },
  { value: "capitalize", label: "Capitalize" },
] as const;

export const FONT_STYLES = [
  { value: "", label: "Default" },
  { value: "normal", label: "Normal" },
  { value: "italic", label: "Italic" },
] as const;

export const TEXT_DECORATIONS = [
  { value: "", label: "Default" },
  { value: "none", label: "None" },
  { value: "underline", label: "Underline" },
  { value: "line-through", label: "Line through" },
] as const;

export const TEXT_ALIGNS = [
  { value: "", label: "Default" },
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
  { value: "justify", label: "Justify" },
] as const;

export const TEXT_WRAPS = [
  { value: "", label: "Default" },
  { value: "balance", label: "Balance" },
  { value: "pretty", label: "Pretty" },
] as const;

export const WHITE_SPACES = [
  { value: "", label: "Default" },
  { value: "normal", label: "Normal" },
  { value: "nowrap", label: "No wrap" },
  { value: "pre", label: "Pre" },
  { value: "pre-wrap", label: "Pre wrap" },
  { value: "pre-line", label: "Pre line" },
] as const;

export const WORD_BREAKS = [
  { value: "", label: "Default" },
  { value: "normal", label: "Normal" },
  { value: "break-all", label: "Break all" },
  { value: "keep-all", label: "Keep all" },
] as const;

export const MAX_LINE_CLAMP = 20;

const PRESET_STACKS = new Map<string, string>(
  FONT_FAMILIES.filter((entry) => entry.stack).map((entry) => [
    entry.value as string,
    entry.stack as string,
  ])
);

// A custom family is author-typed text that ends up in a style attribute, so it
// is constrained rather than trusted: letters, digits, spaces, hyphens, commas
// and quotes only. That covers every legitimate family list and refuses the
// semicolons/parens/url() that would let it become another declaration.
const SAFE_FAMILY = /^[\w\s,'"-]+$/;

export function sanitizeFontFamily(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return undefined;
  return SAFE_FAMILY.test(trimmed) ? trimmed : undefined;
}

// Which dropdown entry a stored value corresponds to. A stored stack that is not
// one of the presets is a custom entry.
export function familyKeyFor(value: TypographyValue | undefined): string {
  if (!value?.fontFamily) return "";
  for (const [key, stack] of PRESET_STACKS) {
    if (stack === value.fontFamily) return key;
  }
  return "custom";
}

export function stackFor(key: string): string | undefined {
  return PRESET_STACKS.get(key);
}

// Each value is checked, not trusted: the save path does not validate content
// settings, the colour is free text, and in a stylesheet a value holding `}`
// could add rules for the whole page. A value that fails is dropped silently.
const optionValues = (list: readonly { value: string }[]) =>
  new Set(list.map((entry) => entry.value).filter(Boolean));

const WEIGHTS = optionValues(FONT_WEIGHTS);
const STYLES = optionValues(FONT_STYLES);
const TRANSFORMS = optionValues(TEXT_TRANSFORMS);
const DECORATIONS = optionValues(TEXT_DECORATIONS);
const ALIGNS = optionValues(TEXT_ALIGNS);
const WRAPS = optionValues(TEXT_WRAPS);
const SPACES = optionValues(WHITE_SPACES);
const BREAKS = optionValues(WORD_BREAKS);

const HEX_COLOR = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTION_COLOR = /^(rgba?|hsla?)\([\d,.\s%]*\)$/i;
const NAMED_COLOR = /^[a-z]+$/i;
export const CSS_VARIABLE_NAME = /^--[\w-]+$/;
// A fallback after the name is refused, so the value cannot carry other CSS.
const VARIABLE_COLOR = /^var\((--[\w-]+)\)$/;

// The name inside a var() color, for example "--color-card".
export function colorVariableName(value: string | undefined): string | undefined {
  return value === undefined ? undefined : VARIABLE_COLOR.exec(value)?.[1];
}

export function isSafeColor(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (HEX_COLOR.test(value) || FUNCTION_COLOR.test(value) || NAMED_COLOR.test(value) || VARIABLE_COLOR.test(value))
  );
}

function measure(value: unknown, unit: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const chosen = unit ?? "px";
  if (typeof chosen !== "string" || !TYPOGRAPHY_UNITS.includes(chosen)) {
    return undefined;
  }
  return `${value}${chosen}`;
}

function listed(set: Set<string>, value: unknown): string | undefined {
  return typeof value === "string" && set.has(value) ? value : undefined;
}

// The parts of a typography value that are set and pass their check. A size
// and its unit are one part, such as `20px`.
export function typographyParts(raw: unknown): Partial<Record<TypographySetting, string>> {
  if (!raw || typeof raw !== "object") return {};

  const value = raw as Record<string, unknown>;
  const lineHeight = value.lineHeight;
  const lines = value.lineClamp;

  const parts: Record<TypographySetting, string | undefined> = {
    fontFamily: typeof value.fontFamily === "string" ? sanitizeFontFamily(value.fontFamily) : undefined,
    fontSize: measure(value.fontSize, value.fontSizeUnit),
    fontWeight: listed(WEIGHTS, value.fontWeight),
    fontStyle: listed(STYLES, value.fontStyle),
    textTransform: listed(TRANSFORMS, value.textTransform),
    textDecoration: listed(DECORATIONS, value.textDecoration),
    // Unitless: a plain ratio scales with the font size, which is what a line
    // height almost always wants.
    lineHeight:
      typeof lineHeight === "number" && Number.isFinite(lineHeight) ? String(lineHeight) : undefined,
    letterSpacing: measure(value.letterSpacing, value.letterSpacingUnit),
    color: isSafeColor(value.color) ? value.color : undefined,
    textAlign: listed(ALIGNS, value.textAlign),
    wordSpacing: measure(value.wordSpacing, value.wordSpacingUnit),
    textDecorationColor: isSafeColor(value.textDecorationColor) ? value.textDecorationColor : undefined,
    textDecorationThickness: measure(value.textDecorationThickness, value.textDecorationThicknessUnit),
    textUnderlineOffset: measure(value.textUnderlineOffset, value.textUnderlineOffsetUnit),
    textWrap: listed(WRAPS, value.textWrap),
    whiteSpace: listed(SPACES, value.whiteSpace),
    wordBreak: listed(BREAKS, value.wordBreak),
    lineClamp:
      Number.isInteger(lines) && (lines as number) >= 1 && (lines as number) <= MAX_LINE_CLAMP
        ? String(lines)
        : undefined,
  };

  return Object.fromEntries(Object.entries(parts).filter(([, part]) => part !== undefined));
}


// The CSS a typography value maps to, as [kebab-case property, value] pairs.
// Every property is emitted only when set, so an untouched typography group
// contributes no CSS and whatever the theme provides still applies.
export function typographyDeclarations(raw: unknown): [string, string][] {
  return Object.entries(typographyParts(raw)).flatMap(([part, value]): [string, string][] =>
    // The prefixed form is the one every browser supports.
    part === "lineClamp"
      ? [
          ["display", "-webkit-box"],
          ["-webkit-box-orient", "vertical"],
          ["-webkit-line-clamp", value],
          ["overflow", "hidden"],
        ]
      : [[kebabCase(part), value]]
  );
}

const camelCase = (property: string) =>
  property.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

// For an element that styles one of its own parts from its own typography
// setting, as an inline style.
export function typographyToCss(raw: unknown): CSSProperties {
  return Object.fromEntries(
    typographyDeclarations(raw).map(([property, value]) => [camelCase(property), value])
  ) as CSSProperties;
}
