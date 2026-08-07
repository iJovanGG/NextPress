"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { SelectOption } from "NextPress/components/input-controls/types";
import type { ChoiceControlHandle, ControlChangeHandler, ControlHandle, FormHandle } from "../shared/formHandles";
import type { FormField } from "../shared/formTypes";
import {
  EMPTY_UI_STATE,
  errorOf,
  isChoiceField,
  isRunning,
  resetUiState,
  sameValue,
  shownField,
  valueInOptions,
  withDevError,
  withDisabled,
  withHandlerError,
  withOptions,
  withoutDevError,
  withoutErrors,
  withRunning,
  type FormUiState,
} from "./formUiState";
import { useStateWithLatest } from "./useStateWithLatest";

interface FormControlsInput {
  fields: readonly FormField[];
  valuesRef: RefObject<Record<string, unknown>>;
  // Sets the value, runs the check of the field, and clears the upload ids of a file field.
  changeValue: (field: FormField, value: unknown) => void;
  // Sets the value with no check.
  writeValue: (name: string, value: unknown) => void;
  addClasses: (names: string[]) => void;
  removeClasses: (names: string[]) => void;
  // Starts the whole form again, as "Send again" does.
  restart: () => void;
}

// What a form shows for one field.
export interface FieldState {
  field: FormField;
  error?: string;
  disabled: boolean;
  busy: boolean;
}

export interface FormControls {
  handle: FormHandle;
  // The user changed the control: the errors of the control go, the value is set, and its handler runs.
  userChanged: (field: FormField, value: unknown) => void;
  stateOf: (field: FormField) => FieldState;
  // The errors of fields that show no control, with the field name in front.
  hiddenErrors: string[];
  // For render: the reactive form of hasBlockingError.
  hasDevError: boolean;
  // A dev error blocks Send.
  hasBlockingError: () => boolean;
  // Ends when no handler runs.
  whenIdle: () => Promise<void>;
  reset: () => void;
}

const NO_CHAIN: ReadonlySet<string> = new Set();

// What a handle belongs to. The chain holds the controls whose handlers started the run.
// A handle from outside the form has no generation, so it never goes stale.
interface Scope {
  chain: ReadonlySet<string>;
  generation?: number;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The handles of a form, and what its handlers changed. The handles read the latest input, so they stay valid between renders.
export function useFormControls(input: FormControlsInput): FormControls {
  const latest = useRef(input);
  useEffect(() => {
    latest.current = input;
  });

  const [ui, uiRef, setUi] = useStateWithLatest<FormUiState>(EMPTY_UI_STATE);
  // eslint-disable-next-line react-hooks/refs -- the handles read the refs in events, never in render.
  const [controls] = useState(() => buildControls(latest, uiRef, setUi));

  return { ...controls, ...viewOf(input.fields, ui) };
}

function viewOf(fields: readonly FormField[], ui: FormUiState) {
  function stateOf(field: FormField): FieldState {
    const name = field.control.name;
    return { field: shownField(field, ui), error: errorOf(ui, name), disabled: ui.disabled[name] === true, busy: isRunning(ui, name) };
  }

  const hidden = fields.filter((field) => field.control.type === "hidden");
  const failing = hidden.filter((field) => errorOf(ui, field.control.name));
  const hiddenErrors = failing.map((field) => `${field.control.name}: ${errorOf(ui, field.control.name)}`);

  return { stateOf, hiddenErrors, hasDevError: Object.keys(ui.devErrors).length > 0 };
}

type StaticControls = Omit<FormControls, "stateOf" | "hiddenErrors" | "hasDevError">;

function buildControls(
  latest: RefObject<FormControlsInput>,
  uiRef: RefObject<FormUiState>,
  setUi: (state: FormUiState) => void
): StaticControls {
  const pending = new Set<Promise<void>>();
  // Changes on "Send again".
  let generation = 0;

  function changeUi(change: (state: FormUiState) => FormUiState) {
    setUi(change(uiRef.current));
  }

  function fieldNamed(name: string): FormField {
    const field = latest.current.fields.find((candidate) => candidate.control.name === name);
    if (!field) throw new Error(`The form has no field named "${name}".`);
    return field;
  }

  function valueOf(name: string): unknown {
    return latest.current.valuesRef.current[name];
  }

  function setOptions(name: string, options: SelectOption[]) {
    changeUi((state) => withOptions(state, name, options));
    const current = valueOf(name);
    const kept = valueInOptions(current, options);
    if (!sameValue(kept, current)) latest.current.writeValue(name, kept);
  }

  function isStale(scope: Scope): boolean {
    return scope.generation !== undefined && scope.generation !== generation;
  }

  // A stale handle does nothing, so a handler from before "Send again" cannot change the reset form.
  function whenLive(scope: Scope, action: () => void) {
    if (!isStale(scope)) action();
  }

  function controlHandle(name: string, scope: Scope): ControlHandle {
    const field = fieldNamed(name);
    const setChoiceOptions = (options: SelectOption[]) => whenLive(scope, () => setOptions(name, options));
    const choiceMethods = isChoiceField(field) ? { setOptions: setChoiceOptions } : {};

    return {
      get config() {
        return shownField(fieldNamed(name), uiRef.current).control;
      },
      getValue: () => valueOf(name),
      setValue: (value) =>
        whenLive(scope, () => {
          changeUi((state) => withoutErrors(state, name));
          latest.current.changeValue(fieldNamed(name), value);
        }),
      triggerOnChange() {
        if (isStale(scope)) return Promise.resolve();
        return runHandler(fieldNamed(name), valueOf(name), scope.chain);
      },
      setError: (message) => whenLive(scope, () => changeUi((state) => withDevError(state, name, message))),
      clearError: () => whenLive(scope, () => changeUi((state) => withoutDevError(state, name))),
      disableInput: () => whenLive(scope, () => changeUi((state) => withDisabled(state, name, true))),
      enableInput: () => whenLive(scope, () => changeUi((state) => withDisabled(state, name, false))),
      ...choiceMethods,
    };
  }

  function formHandle(scope: Scope): FormHandle {
    return {
      getControl: (name) => controlHandle(name, scope),
      getChoiceControl(name): ChoiceControlHandle {
        if (!isChoiceField(fieldNamed(name))) throw new Error(`The field "${name}" is not a select, radio or toggles field.`);
        return controlHandle(name, scope) as ChoiceControlHandle;
      },
      addClasses: (...names) => whenLive(scope, () => latest.current.addClasses(names)),
      removeClasses: (...names) => whenLive(scope, () => latest.current.removeClasses(names)),
      reset: () => whenLive(scope, () => latest.current.restart()),
    };
  }

  // The chain holds the controls whose handlers started this run. A handler never runs twice in a chain, so two handlers cannot start each other without end.
  function runHandler(field: FormField, value: unknown, parentChain: ReadonlySet<string>): Promise<void> {
    const name = field.control.name;
    const handler = field.control.onChange as ControlChangeHandler<unknown> | undefined;
    if (!handler) return Promise.resolve();
    if (parentChain.has(name)) {
      console.warn(`The handler of "${name}" did not run again, because it is already in the chain.`);
      return Promise.resolve();
    }

    const scope: Scope = { chain: new Set(parentChain).add(name), generation };
    const run = callHandler(handler, name, value, scope);
    pending.add(run);
    void run.finally(() => pending.delete(run));
    return run;
  }

  // The promise never rejects: an error shows under the control.
  async function callHandler(handler: ControlChangeHandler<unknown>, name: string, value: unknown, scope: Scope) {
    changeUi((state) => withRunning(state, name, 1));
    try {
      await handler(value, controlHandle(name, scope), formHandle(scope));
    } catch (error) {
      console.error(error);
      whenLive(scope, () => changeUi((state) => withHandlerError(state, name, messageOf(error))));
    } finally {
      changeUi((state) => withRunning(state, name, -1));
    }
  }

  function userChanged(field: FormField, value: unknown) {
    changeUi((state) => withoutErrors(state, field.control.name));
    latest.current.changeValue(field, value);
    void runHandler(field, value, NO_CHAIN);
  }

  async function whenIdle() {
    while (pending.size > 0) await Promise.all([...pending]);
  }

  function reset() {
    generation += 1;
    changeUi(resetUiState);
  }

  return {
    handle: formHandle({ chain: NO_CHAIN }),
    userChanged,
    hasBlockingError: () => Object.keys(uiRef.current.devErrors).length > 0,
    whenIdle,
    reset,
  };
}
