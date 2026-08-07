import type { ComponentType } from "react";
import type { CoreFormControl, CoreFormControlType, FormControl } from "./controlTypes";
import type { ControlConfig } from "../types";

// No "use client": a route imports the factories to check a form on the server.
// Only the component modules have it, so a route gets a client reference to a component.

export const REQUIRED = "This field is required.";

// The parts of a control that a factory sets. The form reads them from the control and looks up nothing by `type`.
export interface ControlBehavior {
  component: ComponentType<ControlConfig>;
  // The check of a value in the browser and on the server. An empty value fails only when the control is required.
  validate(value: unknown): string | undefined;
  // What a submission carries when the visitor leaves the field empty.
  emptyValue(): unknown;
}

// A control that has its factory parts.
export type FactoryControl = FormControl & ControlBehavior;

// The settings of one control type: the control with no `type`, as the factory takes it.
type DistributiveOmit<Value, Key extends PropertyKey> = Value extends unknown ? Omit<Value, Key> : never;
export type ControlSettings<Type extends CoreFormControlType> = DistributiveOmit<Extract<CoreFormControl, { type: Type }>, "type">;
export type ControlOfType<Type extends CoreFormControlType> = Extract<CoreFormControl, { type: Type }> & ControlBehavior;

export function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === "" || value === false) return true;
  return Array.isArray(value) && value.length === 0;
}

export function isText(value: unknown): boolean {
  return typeof value === "string";
}

export function isTextList(value: unknown): boolean {
  return Array.isArray(value) && value.every(isText);
}

export function isRecord(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function noRule(): undefined {
  return undefined;
}

// The rules of a control type, apart from "required".
export interface ControlRules<Control> {
  component: ComponentType<never>;
  hasShape: (value: unknown, control: Control) => boolean;
  shapeError: string;
  rules: (control: Control, value: unknown) => string | undefined;
  empty: (control: Control) => unknown;
}

// The methods read the control from `this`, so a copy of the control with other options checks its own options.
export function buildControl<Control extends { required?: boolean }>(
  type: string,
  settings: object,
  parts: ControlRules<Control>
): Control {
  const control = {
    ...settings,
    type,
    component: parts.component as ComponentType<ControlConfig>,
    validate(this: Control, value: unknown) {
      if (isEmpty(value)) return this.required ? REQUIRED : undefined;
      if (!parts.hasShape(value, this)) return parts.shapeError;
      return parts.rules(this, value);
    },
    emptyValue(this: Control) {
      return parts.empty(this);
    },
  };
  return control as unknown as Control;
}

export function defineControl<Type extends CoreFormControlType>(
  type: Type,
  settings: ControlSettings<Type>,
  parts: ControlRules<ControlOfType<Type>>
): ControlOfType<Type> {
  return buildControl<ControlOfType<Type>>(type, settings, parts);
}

export function isFactoryControl(control: FormControl): control is FactoryControl {
  return typeof (control as Partial<ControlBehavior>).validate === "function";
}
