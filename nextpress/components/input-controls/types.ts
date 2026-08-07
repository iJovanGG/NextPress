import type { ReactNode } from "react";
import type { RichTextNode } from "NextPress/components/input-controls/richtext";
import type { PickedMedia } from "NextPress/media/pickedMedia";

// No "use client": validators and form decoders import these on the server.

export type ControlStyleType = "compact" | "regular";

// A control renders its input and nothing else. The host adds the label, the
// description and any rule for when the control shows.
export interface BaseControlConfig<TValue> {
  type: string;
  // A simple control puts it on its input; a composite one posts a hidden
  // input with its JSON value under it.
  name: string;
  id?: string;
  // Shown while `value` is undefined.
  default?: TValue;
  placeholder?: string;
  // A missing value means false. Only a form reads it.
  required?: boolean;
  // The value the field inherits, for example from a wider viewport. Each
  // empty part shows its inherited part as the placeholder.
  inherited?: TValue;
  disabled?: boolean;
  // Defaults to "regular".
  styleType?: ControlStyleType;
  value: TValue | undefined;
  onChange: (value: TValue | undefined) => void;
}

export const LENGTH_UNITS = ["px", "%", "em", "rem", "vw", "vh"] as const;
export type LengthUnit = (typeof LENGTH_UNITS)[number];

export type DimensionUnit = LengthUnit;

export interface DimensionsValue {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
  unit?: DimensionUnit;
  // Whether the four inputs move together. Stored so the toggle survives a
  // reload.
  linked?: boolean;
}

// A size with a unit, or the keyword the config allows.
export type LengthValue = { size: number; unit: LengthUnit } | "auto";

export type TypographyUnit = "px" | "em" | "rem" | "%";

// Elementor-style typography group. Every member is optional: an unset field
// emits no CSS at all, so the theme's own styling shows through rather than
// being overridden with a default.
export interface TypographyValue {
  fontFamily?: string;
  fontSize?: number;
  fontSizeUnit?: TypographyUnit;
  fontWeight?: string;
  fontStyle?: string;
  textTransform?: string;
  textDecoration?: string;
  lineHeight?: number;
  letterSpacing?: number;
  letterSpacingUnit?: TypographyUnit;
  color?: string;
  textAlign?: string;
  wordSpacing?: number;
  wordSpacingUnit?: TypographyUnit;
  textDecorationColor?: string;
  textDecorationThickness?: number;
  textDecorationThicknessUnit?: TypographyUnit;
  textUnderlineOffset?: number;
  textUnderlineOffsetUnit?: TypographyUnit;
  textWrap?: string;
  // Lines shown before the text stops.
  lineClamp?: number;
  whiteSpace?: string;
  wordBreak?: string;
}

// Angle in deg, stops in %.
export interface GradientValue {
  type?: "linear" | "radial";
  angle?: number;
  from?: string;
  fromStop?: number;
  to?: string;
  toStop?: number;
}

// Offsets, blur and spread in px.
export interface BoxShadowValue {
  x?: number;
  y?: number;
  blur?: number;
  spread?: number;
  color?: string;
  inset?: boolean;
}

export const TRANSFORM_ORIGINS = [
  "top left",
  "top",
  "top right",
  "left",
  "center",
  "right",
  "bottom left",
  "bottom",
  "bottom right",
] as const;

// Angles in deg. No 3D and no flip.
export interface TransformValue {
  moveX?: { size: number; unit: LengthUnit };
  moveY?: { size: number; unit: LengthUnit };
  rotate?: number;
  scale?: number;
  skewX?: number;
  skewY?: number;
  origin?: (typeof TRANSFORM_ORIGINS)[number];
}

export const TRANSITION_PROPERTIES = [
  "all",
  "opacity",
  "transform",
  "color",
  "background-color",
  "border-color",
  "box-shadow",
] as const;

export const TRANSITION_TIMINGS = ["ease", "linear", "ease-in", "ease-out", "ease-in-out"] as const;

// One transition. The duration and the delay are in ms.
export interface TransitionValue {
  property?: (typeof TRANSITION_PROPERTIES)[number];
  duration?: number;
  timing?: (typeof TRANSITION_TIMINGS)[number];
  delay?: number;
}

// Blur in px, hue in deg, the rest in %.
export interface FilterValue {
  blur?: number;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  hue?: number;
}

// Offsets and blur in px.
export interface TextShadowValue {
  x?: number;
  y?: number;
  blur?: number;
  color?: string;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface TextControlConfig extends BaseControlConfig<string> {
  type: "text";
  // The native input type. Defaults to "text".
  inputType?: "text" | "email" | "tel" | "url" | "password";
  // For forms in code only: a saved form refuses it. Tells a password manager what to fill.
  autoComplete?: string;
  regex?: string;
  minLength?: number;
  maxLength?: number;
}

export interface TextareaControlConfig extends BaseControlConfig<string> {
  type: "textarea";
  rows?: number;
  maxLength?: number;
}

// Plain data, so a manifest can declare one. `pattern` is a regex source.
export interface HtmlHighlightRule {
  pattern: string;
  // Any CSS colour.
  color: string;
  bold?: boolean;
}

// Raw markup, edited as source.
// HTML attributes as text, one `name|value` per line.
export interface AttributesControlConfig extends BaseControlConfig<string> {
  type: "attributes";
  rows?: number;
  maxLength?: number;
}

export interface HtmlControlConfig extends BaseControlConfig<string> {
  type: "html";
  rows?: number;
  maxLength?: number;
  // Drawn over the HTML colours. Where two rules match the same text, the
  // earlier one wins.
  highlights?: HtmlHighlightRule[];
}

// One <svg> element, edited as source. Pasted code is sanitized; typed code is not.
export interface SvgControlConfig extends BaseControlConfig<string> {
  type: "svg";
  rows?: number;
  maxLength?: number;
}

// Author CSS, edited as source.
export interface CssControlConfig extends BaseControlConfig<string> {
  type: "css";
  rows?: number;
  maxLength?: number;
  // When set, each selector that is not nested in a rule must begin with this
  // word, so the CSS cannot reach outside its element.
  scopeKeyword?: string;
  // Drawn over the CSS colours, like the html control's.
  highlights?: HtmlHighlightRule[];
}

export interface RichTextControlConfig extends BaseControlConfig<RichTextNode[]> {
  type: "richtext";
  // Visible editing height; the editor grows past it as content is added.
  minHeight?: number;
  // Counted against the text content, not the markup, so formatting a word
  // never pushes an author over the limit.
  maxLength?: number;
}

export interface NumberControlConfig extends BaseControlConfig<number> {
  type: "number";
  min?: number;
  max?: number;
  step?: number;
}

// min and max are ISO strings: "2026-11-19" for a date, "14:30" for a time.
export interface DateControlConfig extends BaseControlConfig<string> {
  type: "date";
  min?: string;
  max?: string;
}

// The value is plain local text, "2026-11-26T15:00", with no time zone.
export interface DateTimeControlConfig extends BaseControlConfig<string> {
  type: "datetime";
}

export interface TimeControlConfig extends BaseControlConfig<string> {
  type: "time";
  min?: string;
  max?: string;
}

export interface BooleanControlConfig extends BaseControlConfig<boolean> {
  type: "boolean";
  // Absent means "switch".
  display?: "switch" | "checkbox";
}

export interface SelectControlConfig extends BaseControlConfig<string | string[]> {
  type: "select";
  options: SelectOption[];
  multiple?: boolean;
}

// One page of a multiselect's list.
export interface MultiSelectPage<TOption extends SelectOption> {
  options: TOption[];
  hasMore: boolean;
}

// The value holds whole options, so the chips show labels of items no loaded
// page has. onChange hands back the host's own option objects.
export interface MultiSelectControlConfig<TOption extends SelectOption = SelectOption>
  extends BaseControlConfig<TOption[]> {
  type: "multiselect";
  // Pages start at 1.
  loadMore: (page: number) => Promise<MultiSelectPage<TOption>>;
  search: (text: string, page: number) => Promise<MultiSelectPage<TOption>>;
  // The dropdown row's text; a chip always shows the label.
  listLabel?: (option: TOption) => string;
}

// Holds one option; the loaders and the paging are the multiselect's.
export interface SearchSelectControlConfig<TOption extends SelectOption = SelectOption>
  extends BaseControlConfig<TOption> {
  type: "searchselect";
  loadMore: (page: number) => Promise<MultiSelectPage<TOption>>;
  search: (text: string, page: number) => Promise<MultiSelectPage<TOption>>;
  // The dropdown entry's content; the input always shows the label.
  listLabel?: (option: TOption) => ReactNode;
  // Whether a × button clears the value. Defaults to true.
  clearable?: boolean;
}

export interface RadioControlConfig extends BaseControlConfig<string> {
  type: "radio";
  options: SelectOption[];
}

// One switch for each option. The value lists the options that are on, in the
// order of the options.
export interface TogglesControlConfig extends BaseControlConfig<string[]> {
  type: "toggles";
  options: SelectOption[];
}

export interface ColorControlConfig extends BaseControlConfig<string> {
  type: "color";
  // Shows an opacity input in percent. The value is stored as rgba() when the opacity is below 100.
  alpha?: boolean;
}

export interface DimensionsControlConfig extends BaseControlConfig<DimensionsValue> {
  type: "dimensions";
  min?: number;
  max?: number;
  units?: DimensionUnit[];
  // Shown under the inputs for top, right, bottom and left, in that order.
  labels?: [string, string, string, string];
}

export interface LengthControlConfig extends BaseControlConfig<LengthValue> {
  type: "length";
  min?: number;
  max?: number;
  step?: number;
  units?: LengthUnit[];
  // Adds "auto" to the unit list.
  allowAuto?: boolean;
}

export interface GradientControlConfig extends BaseControlConfig<GradientValue> {
  type: "gradient";
}

export interface BoxShadowControlConfig extends BaseControlConfig<BoxShadowValue> {
  type: "boxshadow";
}

export interface TransformControlConfig extends BaseControlConfig<TransformValue> {
  type: "transform";
}

export interface FilterControlConfig extends BaseControlConfig<FilterValue> {
  type: "filter";
}

export interface TransitionControlConfig extends BaseControlConfig<TransitionValue> {
  type: "transition";
}

export interface TextShadowControlConfig extends BaseControlConfig<TextShadowValue> {
  type: "textshadow";
}

// A typography setting: the keys of a typography value, except the units, which belong to a size.
export type TypographySetting = Exclude<keyof TypographyValue, `${string}Unit`>;

export interface TypographyControlConfig extends BaseControlConfig<TypographyValue> {
  type: "typography";
  // Settings the control does not show, such as lineClamp for a global rule.
  exclude?: TypographySetting[];
}

// One file from the media library, chosen in a modal.
export interface FilePickerControlConfig extends BaseControlConfig<PickedMedia> {
  type: "filepicker";
  // Exact types, as the media library takes them. Empty means every type.
  mediaTypes?: string[];
}

// An ordered list of files from the media library, chosen in a modal. An
// empty gallery is stored as undefined, the same as a cleared file picker.
export interface GalleryControlConfig extends BaseControlConfig<PickedMedia[]> {
  type: "gallery";
  mediaTypes?: string[];
  minItems?: number;
  maxItems?: number;
}

// The value of the icon control: a library icon with its size and color.
export interface IconControlSetting {
  // "" means no icon.
  name: string;
  // Whole pixels, 1 or more.
  width: number;
  height: number;
  // A CSS color or var(--color-x). "" means the text color around the icon.
  color: string;
  // The line width of an outline icon, more than 0. A solid icon ignores it. Absent means 1.5.
  strokeWidth?: number;
}

// One icon from the library. An input that the config hides keeps the value of the `default`.
export interface IconControlConfig extends BaseControlConfig<IconControlSetting> {
  type: "icon";
  // Hides the width and the height inputs.
  hideSize?: boolean;
  hideColor?: boolean;
  hideStroke?: boolean;
}

// The value is the chosen files, also for one file. A submission carries their upload ids.
interface FileUploadBaseConfig extends BaseControlConfig<File[]> {
  type: "fileupload";
  // MIME types that the bucket and the worker accept.
  fileTypes: string[];
  // Bytes.
  maxFileSize: number;
  // Variant label to longest edge in pixels. Absent means no variants.
  sizeVariants?: Record<string, number>;
  // The folder prefix of the uploads, in the private bucket when the field is private, else in the media bucket.
  uploadLocation: string;
  // Seconds from the upload request to the commit deadline.
  uploadValidTime: number;
  multiple: boolean;
  // Only when `multiple` is true.
  maxFiles?: number;
}

// A private field must name its upload type, because the type decides who serves the files.
// A public field without one uses "form".
export type FileUploadPrivacy = { private: true; uploadType: string } | { private?: false; uploadType?: string };

export type FileUploadControlConfig = FileUploadBaseConfig & FileUploadPrivacy;

// Renders no visible input: something else on the screen sets its value.
export interface HiddenControlConfig extends BaseControlConfig<unknown> {
  type: "hidden";
}

// A sub-field's own options, with no loader string: a repeater renders every
// item inline, so a select sub-field cannot call a loader once per item.
export type InlineSelectControlConfig = Omit<SelectControlConfig, "options"> & {
  options: SelectOption[];
};

// What a control config may be inside a repeater item: any control except
// another repeater (out of scope), hidden (nothing to show per item), fileupload
// (a form field only), and multiselect and searchselect (neither is a setting type).
export type RepeaterFieldControlConfig =
  | Exclude<
      ControlConfig,
      | SelectControlConfig
      | RepeaterControlConfig
      | HiddenControlConfig
      | FileUploadControlConfig
      | MultiSelectControlConfig
      | SearchSelectControlConfig
    >
  | InlineSelectControlConfig;

// Host-only, plus the properties a sub-field cannot declare: they belong to a
// top-level field's place in a form, which a sub-field does not have.
type RepeaterSubFieldOmit =
  | "value"
  | "onChange"
  | "name"
  | "id"
  | "styleType"
  | "inherited"
  | "disabled"
  | "placeholder";

// A sub-field declaration: `key`, `label`, `description`, `default` and its
// control type's own options -- no condition, dependsOn, cssVariable,
// hoverCssVariable, hasHover, ignoreHover, ignoreViewport, perViewport, section or tab.
export type RepeaterSubField = OmitFromControl<RepeaterFieldControlConfig, RepeaterSubFieldOmit> & {
  key: string;
  label?: string;
  description?: string;
  agentDescription?: string;
};

export interface RepeaterControlConfig extends BaseControlConfig<Record<string, unknown>[]> {
  type: "repeater";
  fields: RepeaterSubField[];
  // "{key}" shows that sub-field's value. Defaults to "Item".
  itemTitle?: string;
  minItems?: number;
  maxItems?: number;
}

export type ControlConfig =
  | TextControlConfig
  | TextareaControlConfig
  | AttributesControlConfig
  | HtmlControlConfig
  | SvgControlConfig
  | CssControlConfig
  | RichTextControlConfig
  | NumberControlConfig
  | DateControlConfig
  | DateTimeControlConfig
  | TimeControlConfig
  | BooleanControlConfig
  | SelectControlConfig
  | MultiSelectControlConfig
  | SearchSelectControlConfig
  | RadioControlConfig
  | TogglesControlConfig
  | ColorControlConfig
  | DimensionsControlConfig
  | LengthControlConfig
  | GradientControlConfig
  | BoxShadowControlConfig
  | TransformControlConfig
  | FilterControlConfig
  | TransitionControlConfig
  | TextShadowControlConfig
  | TypographyControlConfig
  | FilePickerControlConfig
  | GalleryControlConfig
  | IconControlConfig
  | FileUploadControlConfig
  | HiddenControlConfig
  | RepeaterControlConfig;

export type ControlType = ControlConfig["type"];

// Distributes over the union: a bare Omit widens `type` across every member at
// once, leaving a shape that matches none.
export type OmitFromControl<C, K extends PropertyKey> = C extends unknown
  ? Omit<C, K>
  : never;

// A control as a form declares it: the host supplies the value and onChange.
export type ControlDeclaration = OmitFromControl<ControlConfig, "value" | "onChange">;

// Theme hooks: a stylesheet can restyle a control without knowing which
// utility classes built it. Each size has its own hook, so a cpanel rule does
// not reach the builder panel.
const HOOKS: Record<ControlStyleType, string> = {
  compact: "nextpress-setting",
  regular: "nextpress-control",
};

// The hook plus the control type, for a control's outermost element.
export function controlHook(
  styleType: ControlStyleType | undefined,
  type: ControlType
): string {
  const hook = HOOKS[styleType ?? "regular"];
  return `${hook} ${hook}--${type}`;
}

const INPUT_CLASSES: Record<ControlStyleType, string> = {
  compact:
    "w-full rounded border border-gray-300 px-2 py-1 text-xs text-gray-900 outline-none focus:border-primary dark:border-gray-700 dark:text-gray-100",
  regular:
    "w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs outline-none placeholder:text-gray-400 focus:border-primary/50 focus:ring-3 focus:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-primary",
};

export function inputClasses(styleType: ControlStyleType | undefined): string {
  return INPUT_CLASSES[styleType ?? "regular"];
}

// A composite value with every empty part removed. When no part is left, it is `whenEmpty`:
// nothing for a control with no default, so a cleared control stores nothing.
export function withoutEmptyParts<T extends object>(value: T, whenEmpty?: T): T | undefined {
  const kept = Object.entries(value).filter(([, part]) => part !== undefined && part !== "");
  return kept.length === 0 ? whenEmpty : (Object.fromEntries(kept) as T);
}

const TITLE_PLACEHOLDER = /\{([^{}]+)\}/g;

// A placeholder gets its value only when the value is text or a number, else
// the position. A template with no placeholder gets the position after it.
export function repeaterItemTitle(
  template: string | undefined,
  item: Record<string, unknown>,
  position: number
): string {
  const title = template?.trim() || "Item";
  if (!title.match(TITLE_PLACEHOLDER)) return `${title} ${position}`;

  return title.replace(TITLE_PLACEHOLDER, (_, key: string) => {
    const value = item[key.trim()];
    if (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) {
      return String(value);
    }
    return String(position);
  });
}

export interface HighlightRange {
  from: number;
  to: number;
  rule: HtmlHighlightRule;
}

interface CompiledRule {
  rule: HtmlHighlightRule;
  regex: RegExp;
}

// A rule comes from config, possibly a manifest, so a bad pattern is skipped
// rather than breaking the editor.
export function compileHighlightRules(rules: HtmlHighlightRule[]): CompiledRule[] {
  const compiled: CompiledRule[] = [];
  for (const rule of rules) {
    let regex: RegExp;
    try {
      regex = new RegExp(rule.pattern, "g");
    } catch {
      console.warn(`[nextpress] highlight pattern is not a valid regex: ${rule.pattern}`);
      continue;
    }
    // An empty match would mark nothing and never advance.
    if (regex.test("")) {
      console.warn(`[nextpress] highlight pattern matches empty text: ${rule.pattern}`);
      continue;
    }
    compiled.push({ rule, regex });
  }
  return compiled;
}

// Sorted by position. Where matches overlap, the earlier rule wins.
export function highlightRanges(
  text: string,
  rules: CompiledRule[],
  offset = 0
): HighlightRange[] {
  const taken: HighlightRange[] = [];

  for (const { rule, regex } of rules) {
    regex.lastIndex = 0;
    for (const match of text.matchAll(regex)) {
      const from = offset + match.index;
      const to = from + match[0].length;
      if (taken.some((range) => from < range.to && to > range.from)) continue;
      taken.push({ from, to, rule });
    }
  }

  return taken.sort((a, b) => a.from - b.from);
}
