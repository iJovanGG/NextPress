import type { SelectOption } from "NextPress/components/input-controls/types";
import type { FormField } from "../shared/formTypes";

// What the code of a dev changes in a form, apart from the values. Each change returns a new state.
export interface FormUiState {
  // Blocks Send.
  devErrors: Record<string, string>;
  // From a handler that threw. It does not block Send.
  handlerErrors: Record<string, string>;
  options: Record<string, SelectOption[]>;
  disabled: Record<string, boolean>;
  // The number of running handlers of each control.
  running: Record<string, number>;
}

export const EMPTY_UI_STATE: FormUiState = { devErrors: {}, handlerErrors: {}, options: {}, disabled: {}, running: {} };

function without<Value>(record: Record<string, Value>, name: string): Record<string, Value> {
  const { [name]: _removed, ...others } = record;
  return others;
}

export function withDevError(state: FormUiState, name: string, message: string): FormUiState {
  return { ...state, devErrors: { ...state.devErrors, [name]: message } };
}

export function withoutDevError(state: FormUiState, name: string): FormUiState {
  return { ...state, devErrors: without(state.devErrors, name) };
}

export function withHandlerError(state: FormUiState, name: string, message: string): FormUiState {
  return { ...state, handlerErrors: { ...state.handlerErrors, [name]: message } };
}

export function withoutErrors(state: FormUiState, name: string): FormUiState {
  return { ...state, devErrors: without(state.devErrors, name), handlerErrors: without(state.handlerErrors, name) };
}

export function withOptions(state: FormUiState, name: string, options: SelectOption[]): FormUiState {
  return { ...state, options: { ...state.options, [name]: options } };
}

export function withDisabled(state: FormUiState, name: string, disabled: boolean): FormUiState {
  return { ...state, disabled: { ...state.disabled, [name]: disabled } };
}

export function withRunning(state: FormUiState, name: string, change: 1 | -1): FormUiState {
  const count = (state.running[name] ?? 0) + change;
  return { ...state, running: { ...state.running, [name]: count } };
}

// "Send again": a handler that still runs stays counted.
export function resetUiState(state: FormUiState): FormUiState {
  return { ...EMPTY_UI_STATE, running: state.running };
}

export function isRunning(state: FormUiState, name: string): boolean {
  return (state.running[name] ?? 0) > 0;
}

export function errorOf(state: FormUiState, name: string): string | undefined {
  return state.devErrors[name] ?? state.handlerErrors[name];
}

// Keeps one object per field and options list, so a memoized field skips its render.
const shownFields = new WeakMap<FormField, { options: SelectOption[]; shown: FormField }>();

// The field with the options that a handler set. A field with no replaced options stays as it is.
export function shownField(field: FormField, state: FormUiState): FormField {
  const options = state.options[field.control.name];
  if (!options) return field;

  const cached = shownFields.get(field);
  if (cached?.options === options) return cached.shown;

  const shown = { ...field, control: { ...field.control, options } as FormField["control"] };
  shownFields.set(field, { options, shown });
  return shown;
}

const CHOICE_TYPES: readonly string[] = ["select", "radio", "toggles"];

export function isChoiceField(field: FormField): boolean {
  return CHOICE_TYPES.includes(field.control.type);
}

// A list loses the values that are gone. A single value that is gone becomes undefined.
export function valueInOptions(value: unknown, options: readonly SelectOption[]): unknown {
  if (Array.isArray(value)) return value.filter((entry) => isOptionValue(options, entry));
  if (value === undefined || isOptionValue(options, value)) return value;
  return undefined;
}

function isOptionValue(options: readonly SelectOption[], candidate: unknown): boolean {
  return options.some((option) => option.value === candidate);
}

export function sameValue(first: unknown, second: unknown): boolean {
  if (Array.isArray(first) && Array.isArray(second)) return first.length === second.length && first.every((entry, index) => entry === second[index]);
  return first === second;
}
