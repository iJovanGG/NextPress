import type { ControlType } from "./types";

// No "use client": the factories on the server and the controls in the browser both import it.

// The value of each control type when it has no value.
// A form submits it for an empty field, and a control stores it when it is emptied and has a default.
const EMPTY_BY_TYPE = {
  text: () => "",
  textarea: () => "",
  attributes: () => "",
  html: () => "",
  svg: () => "",
  css: () => "",
  color: () => "",
  date: () => "",
  datetime: () => "",
  time: () => "",
  radio: () => "",
  hidden: () => "",
  select: (control) => (control.multiple ? [] : ""),
  multiselect: () => [],
  toggles: () => [],
  gallery: () => [],
  fileupload: () => [],
  repeater: () => [],
  richtext: () => [],
  boolean: () => false,
  number: () => null,
  length: () => null,
  dimensions: () => null,
  gradient: () => null,
  boxshadow: () => null,
  textshadow: () => null,
  transform: () => null,
  filter: () => null,
  transition: () => null,
  typography: () => null,
  filepicker: () => null,
  icon: () => null,
  searchselect: () => null,
} satisfies Record<ControlType, (control: { multiple?: boolean }) => unknown>;

export function emptyOf(control: { type: ControlType; multiple?: boolean }): unknown {
  return EMPTY_BY_TYPE[control.type](control);
}

// What a control stores when the user empties it. A control with a default stores its empty value,
// so the default does not come back. A control with no default stores nothing.
export function emptiedValue<Value>(
  control: { type: ControlType; multiple?: boolean },
  fallback: unknown
): Value | undefined {
  return fallback === undefined ? undefined : (emptyOf(control) as Value);
}

// Whether a value is the empty value of the control type, or no value at all.
export function isEmptyFor(control: { type: ControlType; multiple?: boolean }, value: unknown): boolean {
  if (value === undefined || value === null) return true;
  const empty = emptyOf(control);
  return Array.isArray(empty) ? Array.isArray(value) && value.length === 0 : value === empty;
}

// Posted by the composite controls; formValues.ts reads it back.
// The empty value of the control type posts as empty text, so the server reads it as no value.
export function jsonFieldValue(control: { type: ControlType }, value: unknown): string {
  return isEmptyFor(control, value) ? "" : JSON.stringify(value);
}
