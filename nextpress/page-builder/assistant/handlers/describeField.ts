import { LENGTH_UNITS } from "NextPress/components/input-controls/types";
import { TYPOGRAPHY_UNITS } from "NextPress/components/input-controls/validators";
import { loadSettingOptions } from "NextPress/page-builder/actions";
import { coerceRichText, richTextToHtml } from "NextPress/components/input-controls/richtext";
import {
  FONT_STYLES,
  FONT_WEIGHTS,
  MAX_LINE_CLAMP,
  TEXT_ALIGNS,
  TEXT_DECORATIONS,
  TEXT_TRANSFORMS,
  TEXT_WRAPS,
  WHITE_SPACES,
  WORD_BREAKS,
} from "NextPress/components/input-controls/typography";
import {
  TYPOGRAPHY_PARTS,
  type ConditionGroup,
  type ConditionTerm,
  type ElementSettingField,
  type SettingOption,
  type SettingSections,
  type TypographyPart,
} from "NextPress/page-builder/element-settings/settingsTypes";

// A field as the model reads it. Properties that a field does not have are left out.
// The fields that the model can see and set.
export const notHidden = <T extends { type: string }>(fields: T[]) => fields.filter((field) => field.type !== "hidden");

export type FieldDescription = Record<string, unknown>;

// Any field or sub-field, read by property name, since each control type has its own.
type LooseField = { key: string; type: string } & Record<string, unknown>;

const OPERATOR_TEXT: Record<string, string> = {
  "==": "=",
  "!in": "not in",
  "!contains": "does not contain",
};

function valueText(value: unknown): string {
  if (value === undefined) return "empty";
  if (Array.isArray(value)) return value.map(valueText).join(", ");
  return typeof value === "string" ? value : JSON.stringify(value);
}

function termText(term: ConditionTerm | ConditionGroup): string {
  if ("terms" in term) return `(${conditionExpression(term)})`;
  const operator = term.operator ?? "==";
  return `${term.name} ${OPERATOR_TEXT[operator] ?? operator} ${valueText(term.value)}`;
}

export function conditionExpression(group: ConditionGroup): string {
  return group.terms.map(termText).join(` ${group.relation ?? "and"} `);
}

const values = (entries: readonly { value: string }[]) => entries.map((entry) => entry.value).filter(Boolean);

const TYPOGRAPHY_PART_DETAILS: Record<TypographyPart, FieldDescription> = {
  fontFamily: {
    type: "text",
    description: "A font stack, for example Georgia, serif. Letters, digits, spaces, commas, quotes and hyphens only.",
  },
  fontSize: { type: "number", unitKey: "fontSizeUnit", units: TYPOGRAPHY_UNITS },
  fontWeight: { type: "text", options: values(FONT_WEIGHTS) },
  fontStyle: { type: "text", options: values(FONT_STYLES) },
  textTransform: { type: "text", options: values(TEXT_TRANSFORMS) },
  textDecoration: { type: "text", options: values(TEXT_DECORATIONS) },
  lineHeight: { type: "number" },
  letterSpacing: { type: "number", unitKey: "letterSpacingUnit", units: TYPOGRAPHY_UNITS },
  color: { type: "color" },
  textAlign: { type: "text", options: values(TEXT_ALIGNS) },
  wordSpacing: { type: "number", unitKey: "wordSpacingUnit", units: TYPOGRAPHY_UNITS },
  textDecorationColor: { type: "color" },
  textDecorationThickness: { type: "number", unitKey: "textDecorationThicknessUnit", units: TYPOGRAPHY_UNITS },
  textUnderlineOffset: { type: "number", unitKey: "textUnderlineOffsetUnit", units: TYPOGRAPHY_UNITS },
  textWrap: { type: "text", options: values(TEXT_WRAPS) },
  whiteSpace: { type: "text", options: values(WHITE_SPACES) },
  wordBreak: { type: "text", options: values(WORD_BREAKS) },
  lineClamp: { type: "number", max: MAX_LINE_CLAMP },
};

const typographyParts = () => TYPOGRAPHY_PARTS.map((key) => ({ key, ...TYPOGRAPHY_PART_DETAILS[key] }));

// The options of a select, radio or toggles field. A loader source is loaded on
// the server, the way the panel loads it.
async function optionValues(elementId: string | undefined, field: LooseField): Promise<string[] | undefined> {
  const options = field.options as SettingOption[] | string | undefined;
  if (options === undefined) return undefined;
  if (Array.isArray(options)) return options.map((option) => option.value);
  if (elementId === undefined) return undefined;
  return (await loadSettingOptions(elementId, field.key, {})).map((option) => option.value);
}

// The stored form of the types that are not a plain value. It tells the model what to write.
export function valueFormat(field: { type: string; units?: readonly string[]; allowAuto?: boolean }): string | undefined {
  const units = (field.units ?? LENGTH_UNITS).map((unit) => `"${unit}"`).join(" | ");
  if (field.type === "length") {
    return `{ "size": number, "unit": ${units} }${field.allowAuto ? ', or "auto"' : ""}. For example { "size": 100, "unit": "vh" }.`;
  }
  if (field.type === "dimensions") {
    return `{ "top": number, "right": number, "bottom": number, "left": number, "unit": ${units} }. Each side is optional.`;
  }
  return undefined;
}

// The default in the form that set_settings takes. Rich text is stored as a tree, but the model writes HTML.
export function defaultValue(field: { type: string; default?: unknown }): unknown {
  if (field.type === "richtext" && field.default !== undefined) return richTextToHtml(coerceRichText(field.default));
  return field.default;
}

// The part of a description that a sub-field and a top-level field share.
async function describeControl(elementId: string | undefined, field: LooseField): Promise<FieldDescription> {
  const units =
    field.type === "dimensions" || field.type === "length" ? (field.units ?? LENGTH_UNITS) : undefined;
  const subFields = field.type === "repeater" ? (field.fields as LooseField[]) : undefined;
  return {
    key: field.key,
    type: field.type,
    label: field.label,
    description: field.agentDescription || field.description || undefined,
    options: await optionValues(elementId, field),
    units,
    format: valueFormat({ type: field.type, units: units as string[] | undefined, allowAuto: field.allowAuto === true }),
    allowAuto: field.allowAuto || undefined,
    min: field.min,
    max: field.max,
    minItems: field.minItems,
    maxItems: field.maxItems,
    mediaTypes: field.mediaTypes,
    default: defaultValue(field),
    fields: subFields && (await Promise.all(subFields.map((sub) => describeControl(undefined, sub)))),
    parts: field.type === "typography" ? typographyParts() : undefined,
  };
}

// One field of the Content tab, the Style tab or the Advanced tab. An element
// id lets the field load its options from a source.
export async function describeField(
  elementId: string | undefined,
  field: ElementSettingField,
  sections: SettingSections = {}
): Promise<FieldDescription> {
  const loose = field as unknown as LooseField;
  const section = field.section === undefined ? undefined : (sections[field.section] ?? field.section);
  const condition = (field as { condition?: ConditionGroup }).condition;
  return {
    ...(await describeControl(elementId, loose)),
    section,
    hover: field.hasHover === true,
    dark: field.supportsDarkmode === true,
    condition: condition ? `shown when ${conditionExpression(condition)}` : undefined,
  };
}
