import type {
  AttributesControlConfig,
  BooleanControlConfig,
  BoxShadowControlConfig,
  ColorControlConfig,
  CssControlConfig,
  DateControlConfig,
  DateTimeControlConfig,
  DimensionsControlConfig,
  FilePickerControlConfig,
  FilterControlConfig,
  GalleryControlConfig,
  IconControlConfig,
  GradientControlConfig,
  HiddenControlConfig,
  HtmlControlConfig,
  SvgControlConfig,
  LengthControlConfig,
  NumberControlConfig,
  RadioControlConfig,
  RepeaterControlConfig,
  TextShadowControlConfig,
  TransformControlConfig,
  TransitionControlConfig,
  RichTextControlConfig,
  SelectControlConfig,
  SelectOption,
  TextareaControlConfig,
  TextControlConfig,
  TimeControlConfig,
  TogglesControlConfig,
  TypographyControlConfig,
} from "NextPress/components/input-controls/types";

// Element settings are declared as plain JSON so a plugin can ship them in its
// manifest.json and they can cross the RSC boundary unchanged.

export type {
  BoxShadowValue,
  DimensionsValue,
  FilterValue,
  TransformValue,
  DimensionUnit,
  GradientValue,
  LengthUnit,
  LengthValue,
  TextShadowValue,
  TypographyUnit,
  TypographyValue,
} from "NextPress/components/input-controls/types";

export type SettingOption = SelectOption;

// Either inline options, or "file:<path>;function:<export>" naming a server-side
// loader. The string form keeps options declarable from JSON -- a plugin can
// never hand over a function, only the name of one.
export type SettingOptionsSource = SettingOption[] | string;

export const OPTIONS_SOURCE_PATTERN = /^file:([^;]+);function:(.+)$/;

export function parseOptionsSource(source: string) {
  const match = OPTIONS_SOURCE_PATTERN.exec(source.trim());
  if (!match) return undefined;
  return { file: match[1].trim(), functionName: match[2].trim() };
}

export type ConditionOperator =
  | "=="
  | "!="
  | "in"
  | "!in"
  | "contains"
  | "!contains"
  | "<"
  | "<="
  | ">"
  | ">=";

export interface ConditionTerm {
  name: string;
  operator?: ConditionOperator;
  value?: unknown;
}

export interface ConditionGroup {
  relation?: "and" | "or";
  terms: (ConditionTerm | ConditionGroup)[];
}

export type SettingCondition = ConditionGroup;

// The parts of a typography value that a style field writes into variables.
// A size and its unit are one part.
export const TYPOGRAPHY_PARTS = [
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
] as const;

export type TypographyPart = (typeof TYPOGRAPHY_PARTS)[number];

// A variable name for every part.
export type TypographyVariables = Record<TypographyPart, string>;

// What every field declares beside its control. The host passes `key` as the
// control's name.
interface ContentProps {
  key: string;
  label?: string;
  description?: string;
  // Read by the builder assistant instead of `description`.
  agentDescription?: string;
  condition?: SettingCondition;
  // Other setting keys whose current values this field needs -- passed as args
  // to a file:...;function:... loader. Sits beside `condition`: that decides
  // whether a field renders, this decides what it contains.
  dependsOn?: string[];
}

// What a style field adds. `V` is a CSS variable name: `--`, a lowercase letter,
// then lowercase letters, digits or `-`. The value for each viewport is set on
// the node class, so the addon's stylesheet gives the variable its default.
interface StyleProps<V> {
  cssVariable: V;
  // The hover value goes into this variable in the normal node rule, so the
  // addon's stylesheet decides where the hover applies.
  hoverCssVariable?: V;
  // With the canvas dark switch on, a change goes into its dark value.
  supportsDarkmode?: boolean;
}

// What a style field adds in place of a variable: the value is written on a selector
// inside the element. Use class names unique to the element, so a nested element is not matched.
interface TargetProps {
  // A descendant selector: tag names, classes, ids, spaces and `>`.
  cssTarget: string;
  // The hover value is written on the target's `:hover`.
  hasHover?: boolean;
  supportsDarkmode?: boolean;
}

// What a host field adds. The host sets these on its own fields only.
interface HostFieldProps {
  // In hover mode, a change goes into the normal value.
  ignoreHover?: boolean;
  // Its value goes into the style map, one value for all viewports.
  ignoreViewport?: boolean;
  // Its value goes into the style map for each viewport.
  perViewport?: boolean;
  // In hover mode, a change goes into its hover value.
  hasHover?: boolean;
  supportsDarkmode?: boolean;
}

// The host supplies these, so a manifest never declares them.
type HostProps = "name" | "id" | "styleType" | "value" | "onChange";

type SettingFieldOf<C> = Omit<C, HostProps> & ContentProps;

export type TextSettingField = SettingFieldOf<TextControlConfig>;
export type TextareaSettingField = SettingFieldOf<TextareaControlConfig>;
export type AttributesSettingField = SettingFieldOf<AttributesControlConfig>;
export type HtmlSettingField = SettingFieldOf<HtmlControlConfig>;
export type SvgSettingField = SettingFieldOf<SvgControlConfig>;
export type RichTextSettingField = SettingFieldOf<RichTextControlConfig>;
export type CssSettingField = SettingFieldOf<CssControlConfig>;
export type NumberSettingField = SettingFieldOf<NumberControlConfig>;
export type DateSettingField = SettingFieldOf<DateControlConfig>;
export type DateTimeSettingField = SettingFieldOf<DateTimeControlConfig>;
export type TimeSettingField = SettingFieldOf<TimeControlConfig>;
export type BooleanSettingField = SettingFieldOf<BooleanControlConfig>;
export type ColorSettingField = SettingFieldOf<ColorControlConfig>;
export type DimensionsSettingField = SettingFieldOf<DimensionsControlConfig>;
export type LengthSettingField = SettingFieldOf<LengthControlConfig>;
export type GradientSettingField = SettingFieldOf<GradientControlConfig>;
export type BoxShadowSettingField = SettingFieldOf<BoxShadowControlConfig>;
export type TransformSettingField = SettingFieldOf<TransformControlConfig>;
export type FilterSettingField = SettingFieldOf<FilterControlConfig>;
export type TransitionSettingField = SettingFieldOf<TransitionControlConfig>;
export type TextShadowSettingField = SettingFieldOf<TextShadowControlConfig>;
export type TypographySettingField = SettingFieldOf<TypographyControlConfig>;
export type FilePickerSettingField = SettingFieldOf<FilePickerControlConfig>;
export type GallerySettingField = SettingFieldOf<GalleryControlConfig>;
export type IconSettingField = SettingFieldOf<IconControlConfig>;
export type RepeaterSettingField = SettingFieldOf<RepeaterControlConfig>;
export type TogglesSettingField = SettingFieldOf<TogglesControlConfig>;
export type RadioSettingField = SettingFieldOf<RadioControlConfig>;
// Stored like any other field but never shown: something else in the editor
// sets its value, and the save path checks it.
export type HiddenSettingField = SettingFieldOf<HiddenControlConfig>;

// A manifest may name a loader instead of listing the options.
export type SelectSettingField = Omit<
  SettingFieldOf<SelectControlConfig>,
  "options"
> & { options: SettingOptionsSource };

export type SettingField =
  | TextSettingField
  | TextareaSettingField
  | AttributesSettingField
  | HtmlSettingField
  | SvgSettingField
  | RichTextSettingField
  | CssSettingField
  | NumberSettingField
  | DateSettingField
  | DateTimeSettingField
  | TimeSettingField
  | BooleanSettingField
  | SelectSettingField
  | ColorSettingField
  | DimensionsSettingField
  | LengthSettingField
  | GradientSettingField
  | BoxShadowSettingField
  | TransformSettingField
  | FilterSettingField
  | TransitionSettingField
  | TextShadowSettingField
  | TypographySettingField
  | FilePickerSettingField
  | GallerySettingField
  | IconSettingField
  | RepeaterSettingField
  | TogglesSettingField
  | RadioSettingField
  | HiddenSettingField;

// Derived, not hand-listed: a new member of SettingField is a new SettingType
// automatically, so the two cannot drift apart.
export type SettingType = SettingField["type"];

// A content field of an element, on the Content tab.
export type ContentField = SettingField & {
  // A key of the element's `sections` map.
  section?: string;
};

// A style field of an element, on the Style tab: the types that one CSS value
// or one set of typography values can fill. It has no default; the addon's
// stylesheet sets that.
type StyleFieldOf<C, V> = Omit<C, HostProps | "default"> &
  ContentProps &
  StyleProps<V> & { default?: undefined; section?: string };

type TargetStyleFieldOf<C> = Omit<C, HostProps | "default"> &
  ContentProps &
  TargetProps & { default?: undefined; section?: string };

// A field of any type but typography also names the one property it writes.
type PropertyStyleFieldOf<C> = TargetStyleFieldOf<C> & {
  // A CSS property name: lowercase words joined by `-`, with an optional leading `-`.
  cssProperty: string;
};

// The style field types that one CSS value fills.
type OneValueConfig =
  | SelectControlConfig
  | NumberControlConfig
  | LengthControlConfig
  | ColorControlConfig
  | DimensionsControlConfig
  | BoxShadowControlConfig
  | TextShadowControlConfig
  | GradientControlConfig
  | FilterControlConfig
  | TransformControlConfig
  | TransitionControlConfig;

// One member for each config, because Omit does not distribute over a union.
type EachVariableField<C> = C extends unknown ? StyleFieldOf<C, string> : never;
type EachPropertyField<C> = C extends unknown ? PropertyStyleFieldOf<C> : never;

export type StyleField =
  | EachVariableField<OneValueConfig>
  | StyleFieldOf<TypographyControlConfig, TypographyVariables>
  | TargetStyleFieldOf<TypographyControlConfig>
  | EachPropertyField<OneValueConfig>;

// A field of the Advanced tab, which the host declares for every element.
export type HostField = SettingField &
  HostFieldProps & {
    section?: string;
  };

// A field as the panel and the generator read it: any of the three kinds. The
// properties of the other kinds are optional here.
export type ElementSettingField = (ContentField | StyleField | HostField) &
  Partial<StyleProps<string | TypographyVariables>> &
  Partial<TargetProps> & { cssProperty?: string } &
  HostFieldProps;

// Section key to label. The map order is the display order, so a key must not
// look like an integer: JavaScript puts those first.
export type SettingSections = Record<string, string>;

export type SettingsValues = Record<string, unknown>;

// A sub-field belongs to its item's place in the form, not to a field's place
// in a form or a panel, so it cannot declare any of these.
const REFUSED_SUB_FIELD_PROPS = [
  "condition",
  "dependsOn",
  "cssVariable",
  "hoverCssVariable",
  "cssTarget",
  "cssProperty",
  "hasHover",
  "ignoreHover",
  "ignoreViewport",
  "perViewport",
  "section",
  "tab",
] as const;

// A manifest is read off disk as plain JSON, so a sub-field may arrive with a
// refused type or property despite what the declared TypeScript type allows.
type LooseSubField = { key: string; type: string } & Record<string, unknown>;

// Why a repeater's declaration is refused, or undefined. Shared by the element
// registry and the page type registry, so the two cannot drift apart on what a
// repeater may declare.
export function repeaterProblem(field: RepeaterSettingField): string | undefined {
  const { cssVariable, cssTarget, hasHover } = field as unknown as Record<string, unknown>;
  if (cssVariable !== undefined) return "a repeater cannot have a cssVariable";
  if (cssTarget !== undefined) return "a repeater cannot have a cssTarget";
  if (hasHover) return "a repeater cannot have hasHover";

  const seenKeys = new Set<string>();

  for (const subField of field.fields as unknown as LooseSubField[]) {
    if (subField.type === "repeater" || subField.type === "hidden") {
      return `sub-field "${subField.key}" cannot be type "${subField.type}"`;
    }

    if (seenKeys.has(subField.key)) return `two sub-fields share the key "${subField.key}"`;
    seenKeys.add(subField.key);

    const refused = REFUSED_SUB_FIELD_PROPS.find((prop) => subField[prop] !== undefined);
    if (refused) return `sub-field "${subField.key}" cannot declare "${refused}"`;

    if (subField.type === "select" && typeof subField.options === "string") {
      return `sub-field "${subField.key}" needs inline options, not a loader`;
    }
  }

  return undefined;
}
