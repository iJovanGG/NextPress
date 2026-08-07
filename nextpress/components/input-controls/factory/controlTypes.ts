import type {
  AttributesControlConfig,
  BaseControlConfig,
  BooleanControlConfig,
  BoxShadowControlConfig,
  ColorControlConfig,
  CssControlConfig,
  DateControlConfig,
  DateTimeControlConfig,
  DimensionsControlConfig,
  FilePickerControlConfig,
  FileUploadControlConfig,
  FilterControlConfig,
  GalleryControlConfig,
  GradientControlConfig,
  HiddenControlConfig,
  HtmlControlConfig,
  IconControlConfig,
  LengthControlConfig,
  MultiSelectControlConfig,
  NumberControlConfig,
  RadioControlConfig,
  RepeaterControlConfig,
  RichTextControlConfig,
  SearchSelectControlConfig,
  SelectControlConfig,
  SvgControlConfig,
  TextareaControlConfig,
  TextControlConfig,
  TextShadowControlConfig,
  TimeControlConfig,
  TogglesControlConfig,
  TransformControlConfig,
  TransitionControlConfig,
  TypographyControlConfig,
} from "../types";
import type { FactoryControl } from "./defineControl";
import type { ControlChangeHandler } from "NextPress/forms/shared/formHandles";

// No "use client": the save action validates with these on the server.

// A control as a field stores it: no value and no handler.
// Distributes over a union, so a config with a union part keeps its shapes.
export type Stored<Config> = Config extends unknown
  ? Omit<Config, "value" | "onChange" | "styleType" | "inherited" | "disabled">
  : never;

// A hidden field is never required, so the type has `required` only to read it as undefined.
export type HiddenFormControl = Stored<HiddenControlConfig> & { required?: never };

// A multi-select is the select control with `multiple`, because the list
// control loads its options from a server.
export type StoredFormControl =
  | Stored<TextControlConfig>
  | Stored<TextareaControlConfig>
  | Stored<NumberControlConfig>
  | Stored<BooleanControlConfig>
  | Stored<SelectControlConfig>
  | Stored<RadioControlConfig>
  | Stored<TogglesControlConfig>
  | Stored<DateControlConfig>
  | Stored<DateTimeControlConfig>
  | Stored<TimeControlConfig>
  | HiddenFormControl
  | FileUploadFormControl;

// saveForm sets the upload location of a builder form. A form in code sets its own.
export type FileUploadFormControl = Stored<FileUploadControlConfig>;

// A stored control plus the handler of a form in code. The value type is the one of the control.
export type InCode<Config extends { value: unknown }> = Stored<Config> & { onChange?: ControlChangeHandler<Config["value"]> };

// A sub-field of a repeater: its control is a factory call, so the repeater loads only the controls it uses.
export interface RepeaterItemField {
  key: string;
  label?: string;
  description?: string;
  control: FactoryControl;
}

export type RepeaterFormControl = Omit<Stored<RepeaterControlConfig>, "fields"> & {
  fields: RepeaterItemField[];
  onChange?: ControlChangeHandler<RepeaterControlConfig["value"]>;
};

// The 33 controls of NextPress. A form from the builder never has a handler, because the database stores no function.
export type CoreFormControl =
  | InCode<TextControlConfig>
  | InCode<TextareaControlConfig>
  | InCode<NumberControlConfig>
  | InCode<BooleanControlConfig>
  | InCode<SelectControlConfig>
  | InCode<RadioControlConfig>
  | InCode<TogglesControlConfig>
  | InCode<DateControlConfig>
  | InCode<DateTimeControlConfig>
  | InCode<TimeControlConfig>
  | (HiddenFormControl & { onChange?: ControlChangeHandler<unknown> })
  | (FileUploadFormControl & { onChange?: ControlChangeHandler<File[] | undefined> })
  | InCode<AttributesControlConfig>
  | InCode<HtmlControlConfig>
  | InCode<SvgControlConfig>
  | InCode<CssControlConfig>
  | InCode<RichTextControlConfig>
  | InCode<ColorControlConfig>
  | InCode<DimensionsControlConfig>
  | InCode<LengthControlConfig>
  | InCode<GradientControlConfig>
  | InCode<BoxShadowControlConfig>
  | InCode<TransformControlConfig>
  | InCode<FilterControlConfig>
  | InCode<TransitionControlConfig>
  | InCode<TextShadowControlConfig>
  | InCode<TypographyControlConfig>
  | InCode<FilePickerControlConfig>
  | InCode<GalleryControlConfig>
  | InCode<IconControlConfig>
  | InCode<MultiSelectControlConfig>
  | InCode<SearchSelectControlConfig>
  | RepeaterFormControl;

// The type of a custom control. An addon names its controls with the `custom:` prefix,
// so a name cannot take the place of a core type, and the core types keep their narrowing.
export type CustomControlType = `custom:${string}`;

// What a form needs from the config of a custom control. The config of the developer extends BaseControlConfig.
export interface CustomControlConfig {
  type: CustomControlType;
  name: string;
  required?: boolean;
  value: unknown;
}

// A custom control of a form in code. The config of the control sets the type of its handler,
// so the handler here takes any value type.
export type CustomFormControl = Stored<BaseControlConfig<unknown> & { type: CustomControlType }> & {
  onChange?: ControlChangeHandler<never>;
};

// A control of a form in code.
export type FormControl = CoreFormControl | CustomFormControl;

// The types a saved form can hold.
export type StoredFormControlType = StoredFormControl["type"];

// The types of the 33 controls, and the types a form in code can hold.
export type CoreFormControlType = CoreFormControl["type"];
export type FormControlType = FormControl["type"];
