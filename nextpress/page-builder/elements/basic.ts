import type {
  ContentField,
  SettingCondition,
  StyleField,
} from "NextPress/page-builder/element-settings/settingsTypes";
import { LINK, LINK_HINT } from "./container";

function options<T extends string>(values: readonly T[]) {
  return values.map((value) => ({ value, label: value }));
}

function choices<T extends string>(values: readonly T[], labels: Record<T, string>) {
  return values.map((value) => ({ value, label: labels[value] }));
}

export const HEADING_TAGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
export const SUBHEADING_TAGS = ["p", "span", "div", ...HEADING_TAGS] as const;
export const DIVIDER_TEXT_TAGS = ["span", "p", "h2", "h3", "h4", "h5", "h6"] as const;
export const BUTTON_VARIANTS = ["primary", "secondary", "outline", "text"] as const;
export const BUTTON_SIZES = ["sm", "md", "lg"] as const;
export const POSITIONS = ["start", "center", "end"] as const;

const HAS_LINK: SettingCondition = { terms: [{ name: "link", operator: "!=", value: "" }] };
const HAS_SUBHEADING: SettingCondition = { terms: [{ name: "subheading", operator: "!=", value: "" }] };
const HAS_DIVIDER_TEXT: SettingCondition = { terms: [{ name: "text", operator: "!=", value: "" }] };

const LINK_FIELD = {
  key: "link",
  type: "text",
  label: "Link",
  placeholder: "https://",
  regex: LINK,
  maxLength: 2048,
  description: LINK_HINT,
} as const;

const NEW_TAB_FIELD = {
  key: "newTab",
  type: "boolean",
  label: "Open in New Tab",
  default: false,
  condition: HAS_LINK,
} as const;

export const ALIGN_LABELS = { start: "Start", center: "Center", end: "End" };

export const headingSettings: ContentField[] = [
  { key: "title", type: "text", label: "Title", default: "Heading", placeholder: "Heading text", maxLength: 200 },
  { key: "tag", type: "select", label: "Title Tag", default: "h2", options: options(HEADING_TAGS) },
  LINK_FIELD,
  NEW_TAB_FIELD,
  { key: "subheading", type: "text", label: "Subheading", placeholder: "Optional subheading", maxLength: 200 },
  {
    key: "subheadingTag",
    type: "select",
    label: "Subheading Tag",
    default: "p",
    options: options(SUBHEADING_TAGS),
    condition: HAS_SUBHEADING,
  },
  {
    key: "subheadingPosition",
    type: "select",
    label: "Subheading Position",
    default: "below",
    options: [
      { value: "above", label: "Above" },
      { value: "below", label: "Below" },
    ],
    condition: HAS_SUBHEADING,
  },
];

export const headingStyleSettings: StyleField[] = [
  {
    key: "titleTypography",
    type: "typography",
    label: "Title Typography",
    cssTarget: ".np-core-heading__title",
    supportsDarkmode: true,
  },
  {
    key: "subheadingTypography",
    type: "typography",
    label: "Subheading Typography",
    cssTarget: ".np-core-heading__subheading",
    supportsDarkmode: true,
    condition: HAS_SUBHEADING,
  },
];

export const textSettings: ContentField[] = [
  {
    key: "text",
    type: "richtext",
    label: "Text",
    default: [{ tag: "p", children: ["Paragraph text."] }],
    placeholder: "Write something…",
    minHeight: 120,
    maxLength: 2000,
  },
];

export const buttonSettings: ContentField[] = [
  { key: "text", type: "text", label: "Text", default: "Click here", maxLength: 100 },
  LINK_FIELD,
  NEW_TAB_FIELD,
  { key: "nofollow", type: "boolean", label: "Nofollow", default: false, condition: HAS_LINK },
  {
    key: "variant",
    type: "select",
    label: "Variant",
    default: "primary",
    options: choices(BUTTON_VARIANTS, { primary: "Primary", secondary: "Secondary", outline: "Outline", text: "Text" }),
  },
  {
    key: "size",
    type: "select",
    label: "Size",
    default: "md",
    options: choices(BUTTON_SIZES, { sm: "Small", md: "Medium", lg: "Large" }),
  },
  { key: "fullWidth", type: "boolean", label: "Full Width", default: false },
];

export const buttonStyleSettings: StyleField[] = [
  {
    key: "buttonColor",
    type: "color",
    label: "Background Color",
    cssVariable: "--np-button-background",
    hoverCssVariable: "--np-button-background-hover",
    supportsDarkmode: true,
  },
];

export const dividerSettings: ContentField[] = [
  { key: "text", type: "text", label: "Text", maxLength: 100 },
  {
    key: "textPosition",
    type: "select",
    label: "Text Position",
    default: "center",
    options: choices(POSITIONS, ALIGN_LABELS),
    condition: HAS_DIVIDER_TEXT,
  },
  {
    key: "textTag",
    type: "select",
    label: "Text Tag",
    default: "span",
    options: options(DIVIDER_TEXT_TAGS),
    condition: HAS_DIVIDER_TEXT,
  },
];

export const dividerStyleSettings: StyleField[] = [
  {
    key: "lineStyle",
    type: "select",
    label: "Line Style",
    cssVariable: "--np-divider-style",
    options: options(["solid", "dashed", "dotted", "double"] as const),
  },
  {
    key: "thickness",
    type: "length",
    label: "Thickness",
    cssVariable: "--np-divider-thickness",
    min: 0,
    max: 100,
  },
  {
    key: "lineWidth",
    type: "length",
    label: "Width",
    cssVariable: "--np-divider-width",
    min: 0,
    max: 10000,
  },
  { key: "color", type: "color", label: "Color", cssVariable: "--np-divider-color" },
  {
    key: "align",
    type: "select",
    label: "Align",
    cssVariable: "--np-divider-align",
    options: choices(POSITIONS, ALIGN_LABELS),
  },
  {
    key: "textGap",
    type: "length",
    label: "Text Gap",
    cssVariable: "--np-divider-gap",
    min: 0,
    max: 1000,
    condition: HAS_DIVIDER_TEXT,
  },
];

export const spacerSettings: ContentField[] = [];

export const spacerStyleSettings: StyleField[] = [
  {
    key: "spacerHeight",
    type: "length",
    label: "Height",
    cssVariable: "--np-spacer-height",
    min: 0,
    max: 10000,
  },
];

// A stored value is not revalidated on read, so an unknown choice falls back
// rather than reaching createElement as an arbitrary tag name.
export function oneOf<T extends string>(allowed: readonly T[], raw: unknown, fallback: T): T {
  return allowed.find((value) => value === raw) ?? fallback;
}
