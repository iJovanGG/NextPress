import type { ComponentType } from "react";
import AttributesControl from "./components/AttributesControl";
import BooleanControl from "./components/BooleanControl";
import BoxShadowControl from "./components/BoxShadowControl";
import ColorControl from "./components/ColorControl";
import DateControl from "./components/DateControl";
import DateTimeControl from "./components/DateTimeControl";
import DimensionsControl from "./components/DimensionsControl";
import CssControl from "./components/CssControlLoader";
import HtmlControl from "./components/HtmlControlLoader";
import SvgControl from "./components/SvgControlLoader";
import FilePickerControl from "./components/FilePickerControl";
import FileUploadControl from "./components/FileUploadControl";
import FilterControl from "./components/FilterControl";
import GalleryControl from "./components/GalleryControl";
import GradientControl from "./components/GradientControl";
import HiddenControl from "./components/HiddenControl";
import IconControl from "./components/IconControl";
import LengthControl from "./components/LengthControl";
import MultiSelectControl from "./components/MultiSelectControl";
import NumberControl from "./components/NumberControl";
import RadioControl from "./components/RadioControl";
import RepeaterControl from "./components/RepeaterControl";
import RichTextControl from "./components/RichTextControl";
import SearchSelectControl from "./components/SearchSelectControl";
import SelectControl from "./components/SelectControl";
import TimeControl from "./components/TimeControl";
import TextControl from "./components/TextControl";
import TextareaControl from "./components/TextareaControl";
import TextShadowControl from "./components/TextShadowControl";
import TogglesControl from "./components/TogglesControl";
import TransformControl from "./components/TransformControl";
import TransitionControl from "./components/TransitionControl";
import TypographyControl from "./components/TypographyControl";
import type { ControlConfig, ControlType } from "./types";

// What rejects a value lives in validators.ts instead: the save path validates
// too, and it cannot import this module without pulling the controls into a
// server action.
//
// `satisfies` keeps the lookup exhaustive: a ControlType with no entry is a
// compile error, not a blank form.
export const inputControls = {
  text: TextControl,
  textarea: TextareaControl,
  attributes: AttributesControl,
  html: HtmlControl,
  svg: SvgControl,
  css: CssControl,
  richtext: RichTextControl,
  number: NumberControl,
  date: DateControl,
  datetime: DateTimeControl,
  time: TimeControl,
  boolean: BooleanControl,
  color: ColorControl,
  dimensions: DimensionsControl,
  length: LengthControl,
  gradient: GradientControl,
  boxshadow: BoxShadowControl,
  transform: TransformControl,
  filter: FilterControl,
  transition: TransitionControl,
  textshadow: TextShadowControl,
  typography: TypographyControl,
  filepicker: FilePickerControl,
  gallery: GalleryControl,
  icon: IconControl,
  fileupload: FileUploadControl,
  repeater: RepeaterControl,
  select: SelectControl,
  multiselect: MultiSelectControl,
  searchselect: SearchSelectControl,
  radio: RadioControl,
  toggles: TogglesControl,
  hidden: HiddenControl,
} satisfies { [T in ControlType]: ComponentType<Extract<ControlConfig, { type: T }>> };

export interface ControlDefinition {
  Component: ComponentType<ControlConfig>;
}

// The lookup cannot correlate a key with its own config type, so callers
// narrow here once instead of at every use.
export function controlFor(type: ControlType): ControlDefinition | undefined {
  const Component = inputControls[type] as ComponentType<ControlConfig> | undefined;
  return Component ? { Component } : undefined;
}
