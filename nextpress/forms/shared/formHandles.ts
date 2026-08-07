import type { SelectOption } from "NextPress/components/input-controls/types";
import type { FormControl } from "./formTypes";

// No "use client": a server action and a form share a field list, so the types of its handlers live here.

// What a handler gets to read and change one control.
export interface ControlHandle {
  // The field control with the options that the user sees. Read only.
  readonly config: Readonly<FormControl>;
  // The latest value, also right after a `setValue` in the same handler.
  getValue(): unknown;
  // Runs the check of the field, as for user input. It never runs the handler of the control.
  setValue(value: unknown): void;
  // Runs the handler of the control with its current value. The promise ends with the handler and never rejects.
  // A handler that is already in the chain does not run again.
  triggerOnChange(): Promise<void>;
  // Shows the message under the control. It blocks Send until the next change of the control or `clearError`.
  setError(message: string): void;
  clearError(): void;
  // Blocks the input of the user. The form still checks and sends the value.
  disableInput(): void;
  enableInput(): void;
}

// The handle of a select, radio or toggles control.
export interface ChoiceControlHandle extends ControlHandle {
  // Replaces the options. A value that is not in the new options is cleared, and no handler runs.
  setOptions(options: SelectOption[]): void;
}

// What a handler gets to reach the other controls of its form.
export interface FormHandle {
  // Throws when the form has no field of the name.
  getControl(name: string): ControlHandle;
  // Throws when the form has no field of the name, or when the field is not a select, radio or toggles field.
  getChoiceControl(name: string): ChoiceControlHandle;
  // Adds classes to the `<form>` element. A name with spaces counts as many names, and a class that is already there stays one time.
  addClasses(...names: string[]): void;
  // Removes the classes that it names. It never removes `np-form` or the classes of the `className` prop.
  removeClasses(...names: string[]): void;
  // Starts the form again, as "Send again" does: the start values, no errors, no uploads.
  reset(): void;
}

// Runs when the user changes the control. The value is `undefined` for a cleared input.
export type ControlChangeHandler<Value> = (value: Value, control: ControlHandle, form: FormHandle) => void | Promise<void>;
