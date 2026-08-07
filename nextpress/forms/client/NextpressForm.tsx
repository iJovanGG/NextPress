"use client";

import {
  memo,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  type Ref,
} from "react";
import FieldView from "./FieldView";
import { BOT_CHECK_FAILED } from "../shared/botDetectionMessages";
import { fieldSpanClasses } from "../shared/fieldWidths";
import {
  checkPreparedFields,
  validateFields,
  fieldValueProblem,
  fileChoicesProblem,
  type FieldErrors,
} from "../shared/formChecks";
import { fieldHas, isFileField, type FileField, type FormField } from "../shared/formTypes";
import {
  postTo,
  prepareAt,
  sendPrepare,
  sendSubmission,
  type PrepareAction,
  type SubmitAction,
  type SubmitResult,
} from "../shared/sendSubmission";
import { NextpressFormContext, type FormStatus } from "./NextpressFormContext";
import { uploadFiles } from "./uploadFiles";
import { useFormControls } from "./useFormControls";
import { useStateWithLatest } from "./useStateWithLatest";
import type { FormHandle } from "../shared/formHandles";

export type {
  PrepareAction,
  PrepareResult,
  SubmissionPayload,
  SubmitAction,
  SubmitResult,
} from "../shared/sendSubmission";

// Exactly one: a URL the browser posts JSON to, or a server action.
type Destination = { target: string; action?: undefined } | { action: SubmitAction; target?: undefined };

export type NextpressFormProps = Destination & {
  fields: FormField[];
  // Rendered as written. Use NextpressFormFields for the fields and NextpressFormSubmitButton to send.
  children?: ReactNode;
  // Classes for the `<form>` element, after `np-form`.
  className?: string;
  // Sent in the payload, so the receiver can load the form and check the values.
  formId?: number;
  // Runs one time after a successful send, when the form is locked. A dev shows the success view here.
  // While a returned promise runs, the form stays busy, for example during a redirect.
  onSuccess?: (result: SubmitResult, form: FormHandle) => void | Promise<void>;
  // Runs when the form starts again, from "Send again", `reset()` or a child.
  onReset?: () => void;
  // The builder canvas: the fields show, and a submit does nothing.
  inert?: boolean;
  // Gets the upload tickets of the files: a URL the browser posts JSON to, or a server action.
  // Without it, a file field is disabled.
  prepare?: string | PrepareAction;
  // The values the form starts with, by field name. A field with no entry starts with its default.
  // The form reads it once. To show other values, change the `key` of the form.
  initialValues?: Record<string, unknown>;
  // Gives the handle of the form, to set the value of a control from outside.
  ref?: Ref<FormHandle>;
};

function startValues(fields: readonly FormField[], initialValues: Record<string, unknown>): Record<string, unknown> {
  const entries = fields.map((field) => [field.control.name, initialValueOf(field, initialValues)]);
  return Object.fromEntries(entries);
}

function initialValueOf(field: FormField, initialValues: Record<string, unknown>): unknown {
  const name = field.control.name;
  return Object.hasOwn(initialValues, name) ? initialValues[name] : field.control.default;
}

// A name with spaces counts as many names.
function classNamesOf(names: string[]): string[] {
  return names.flatMap((name) => name.split(/\s+/)).filter((name) => name !== "");
}

function submitActionOf(destination: Destination): SubmitAction {
  if (destination.action) return destination.action;
  return postTo(destination.target);
}

function prepareActionOf(prepare: string | PrepareAction): PrepareAction {
  return typeof prepare === "string" ? prepareAt(prepare) : prepare;
}

// Before its upload, a file field holds the chosen files, so it has its own check.
function valueProblem(field: FormField, value: unknown): string | undefined {
  return isFileField(field) ? fileChoicesProblem(field, value) : fieldValueProblem(field, value);
}

function chosenFiles(fileFields: FileField[], values: Record<string, unknown>): Record<string, File[]> {
  const files: Record<string, File[]> = {};
  for (const field of fileFields) {
    const chosen = (values[field.control.name] as File[] | undefined) ?? [];
    if (chosen.length > 0) files[field.control.name] = chosen;
  }
  return files;
}

// What a prepare checks about each file. The bytes go to the bucket after it.
function describeFile(file: File) {
  return { name: file.name, type: file.type, size: file.size };
}

function fileDescriptions(files: Record<string, File[]>): Record<string, unknown> {
  const descriptions: Record<string, unknown> = {};
  for (const [name, list] of Object.entries(files)) descriptions[name] = list.map(describeFile);
  return descriptions;
}

function withFieldError(errors: FieldErrors, name: string, problem: string | undefined): FieldErrors {
  const { [name]: _removed, ...others } = errors;
  return problem ? { ...others, [name]: problem } : others;
}

// A refused file field loses its files, so the visitor chooses them again.
function withoutFiles(values: Record<string, unknown>, fileFields: FileField[], errors: FieldErrors): Record<string, unknown> {
  const cleared = fileFields.filter((field) => errors[field.control.name]).map((field) => [field.control.name, undefined]);
  return { ...values, ...Object.fromEntries(cleared) };
}

function hasFileError(fileFields: FileField[], errors: FieldErrors | undefined): boolean {
  return fileFields.some((field) => errors?.[field.control.name]);
}

function UploadStatuses({ statuses }: { statuses: Map<File, string> }) {
  if (statuses.size === 0) return null;
  return (
    <ul className="np-form__uploads" role="status">
      {/* The order of the files never changes during an upload, and two files can share a name. */}
      {[...statuses].map(([file, status], index) => (
        <li key={index}>
          {file.name}: {status}
        </li>
      ))}
    </ul>
  );
}

type GridFieldProps = Omit<ComponentProps<typeof FieldView>, "onChange"> & {
  declaredField: FormField;
  onChange: (field: FormField, value: unknown) => void;
};

// Memo with stable props: a key press renders only the changed field.
const GridField = memo(function GridField({ declaredField, onChange, ...props }: GridFieldProps) {
  const view = <FieldView {...props} onChange={(value) => onChange(declaredField, value)} />;
  // A hidden input takes no grid cell, so it gets no wrapper.
  if (!fieldHas(props.field.control.type, "label")) return view;

  return <div className={`${fieldSpanClasses(props.field.widths)} np-form__field`}>{view}</div>;
});

// Bots fill every input. People never see this one, so any value marks a bot.
function Honeypot({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div aria-hidden="true" className="np-form__honeypot">
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function browserZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

const BOT_TOKEN_WAIT_MS = 10_000;
const BOT_TOKEN_POLL_MS = 100;
const BOT_SCRIPT_BLOCKED = "The bot check could not load. Turn off blockers for this site or try again later.";

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export default function NextpressForm(props: NextpressFormProps) {
  const { fields, formId, className, inert } = props;

  const idPrefix = useId();
  const [starting] = useState(() => startValues(fields, props.initialValues ?? {}));
  const [values, valuesRef, updateValues] = useStateWithLatest(starting);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string>();
  const [honeypot, setHoneypot] = useState("");
  const [, botTokenRef, updateBotToken] = useStateWithLatest<string | undefined>(undefined);
  // A new run mounts a new widget, because a token works for one send only.
  const [widgetRun, setWidgetRun] = useState(0);
  // The error text of a script or widget failure. The next send shows it at once instead of waiting for a token.
  const [, botProblemRef, updateBotProblem] = useStateWithLatest<string | undefined>(undefined);
  // The number of shown widgets. With none, the form sends no token and waits for none.
  const shownWidgets = useRef(0);
  const [classesFromHandle, setClassesFromHandle] = useState<string[]>([]);
  const [status, setStatus] = useState<FormStatus>("editing");
  // The uploads of the chosen files, kept after an error on another field so a resend skips them.
  const [, uploadIdsRef, updateUploadIds] = useStateWithLatest<Record<string, string[]> | undefined>(undefined);
  const [fileStatuses, setFileStatuses] = useState(new Map<File, string>());
  const unmounted = useRef(new AbortController());
  const formRef = useRef<HTMLFormElement>(null);
  const fileFields = fields.filter(isFileField);
  const [waitingForHandlers, waitingRef, updateWaiting] = useStateWithLatest(false);
  const controls = useFormControls({ fields, valuesRef, changeValue, writeValue, addClasses,
    removeClasses, restart });
  useImperativeHandle(props.ref, () => controls.handle, [controls.handle]);

  useEffect(() => {
    const controller = new AbortController();
    unmounted.current = controller;
    return () => controller.abort();
  }, []);

  const registerBotWidget = useCallback(() => {
    shownWidgets.current += 1;
    return () => {
      shownWidgets.current -= 1;
    };
  }, []);

  function changeValue(field: FormField, value: unknown) {
    updateValues({ ...valuesRef.current, [field.control.name]: value });
    setFieldErrors((current) => withFieldError(current, field.control.name, valueProblem(field, value)));
    if (isFileField(field)) updateUploadIds(undefined);
  }

  // For a value that a handler cleared: the check waits for the next change.
  function writeValue(name: string, value: unknown) {
    updateValues({ ...valuesRef.current, [name]: value });
    setFieldErrors((current) => withFieldError(current, name, undefined));
  }

  function addClasses(names: string[]) {
    const added = classNamesOf(names);
    setClassesFromHandle((current) => [...new Set([...current, ...added])]);
  }

  function removeClasses(names: string[]) {
    const removed = classNamesOf(names);
    setClassesFromHandle((current) => current.filter((name) => !removed.includes(name)));
  }

  // An error shows under its control, so a send that has one stops.
  function cannotSend(errors: FieldErrors): boolean {
    return Object.keys(errors).length > 0 || controls.hasBlockingError();
  }

  function setFileStatus(file: File, fileStatus: string) {
    setFileStatuses((current) => new Map(current).set(file, fileStatus));
  }

  // A token that arrives after a widget error shows that the widget recovered.
  function receiveBotToken(token: string | undefined) {
    if (token) updateBotProblem(undefined);
    updateBotToken(token);
  }

  // The Cloudflare token works for one check, so the next send needs a new widget.
  function startNewWidget() {
    if (shownWidgets.current === 0) return;
    updateBotProblem(undefined);
    updateBotToken(undefined);
    setWidgetRun((run) => run + 1);
  }

  // Waits for the token of the widget. Returns the error text when the form has no token to send.
  async function botTokenProblem(): Promise<string | undefined> {
    if (shownWidgets.current === 0) return undefined;

    const deadline = Date.now() + BOT_TOKEN_WAIT_MS;
    while (!botTokenRef.current) {
      if (botProblemRef.current) return botProblemRef.current;
      if (unmounted.current.signal.aborted || Date.now() >= deadline) return BOT_CHECK_FAILED;
      await sleep(BOT_TOKEN_POLL_MS);
    }
    return undefined;
  }

  // Without a token to send, the form goes back to editing with the error.
  async function waitForBotToken(): Promise<boolean> {
    const problem = await botTokenProblem();
    if (!problem) return true;

    backToEditing(undefined, problem);
    return false;
  }

  // A file error drops all uploads, so the next send prepares every file again.
  function backToEditing(errors: FieldErrors | undefined, error: string | undefined) {
    startNewWidget();
    setStatus("editing");
    setFieldErrors(errors ?? {});
    setFormError(error);
    if (!hasFileError(fileFields, errors)) return;
    updateValues(withoutFiles(valuesRef.current, fileFields, errors ?? {}));
    updateUploadIds(undefined);
  }

  async function sendValues(sentUploadIds: Record<string, string[]> = {}) {
    const checked = validateFields({ fields }, { ...valuesRef.current, ...sentUploadIds });
    setFieldErrors(checked.fieldErrors);
    if (cannotSend(checked.fieldErrors)) return;

    setFormError(undefined);
    setStatus("sending");
    const hasToken = await waitForBotToken();
    if (!hasToken) return;
    const result = await sendSubmission(submitActionOf(props), { formId, values: checked.values, honeypot, timeZone: browserZone(), botToken: botTokenRef.current });
    if (!result.ok) {
      backToEditing(result.fieldErrors, result.error);
      return;
    }
    setStatus("sent");
    const pending = props.onSuccess?.(result, controls.handle);
    if (pending instanceof Promise) await stayBusyUntil(pending);
  }

  // A handler that reset the form keeps its reset: only a "sent" status goes back to "sending".
  async function stayBusyUntil(pending: Promise<void>) {
    setStatus((current) => (current === "sent" ? "sending" : current));
    await pending.catch(() => undefined);
    setStatus((current) => (current === "sending" ? "sent" : current));
  }

  async function prepareAndUpload(prepare: string | PrepareAction, files: Record<string, File[]>) {
    const checked = checkPreparedFields(fields, valuesRef.current);
    setFieldErrors(checked.fieldErrors);
    if (cannotSend(checked.fieldErrors)) return;

    setFormError(undefined);
    setFileStatuses(new Map());
    setStatus("sending");
    const hasToken = await waitForBotToken();
    if (!hasToken) return;
    const payload = { formId, values: { ...checked.values, ...fileDescriptions(files) }, honeypot, timeZone: browserZone(), botToken: botTokenRef.current };
    const prepared = await sendPrepare(prepareActionOf(prepare), payload);
    if (!prepared.ok) {
      backToEditing(prepared.fieldErrors, prepared.error);
      return;
    }
    // The prepare used the token, so the submit waits for a new one.
    startNewWidget();

    const uploaded = await uploadFiles(files, prepared.tickets, setFileStatus, unmounted.current.signal);
    if (unmounted.current.signal.aborted) return;
    // A failed file has no checked object in the bucket, so its ids never reach the submit.
    if (Object.keys(uploaded.fieldErrors).length > 0) {
      backToEditing(uploaded.fieldErrors, undefined);
      return;
    }
    updateUploadIds(uploaded.uploadIds);
    await sendValues(uploaded.uploadIds);
  }

  // A running handler can still change values, so a send starts when no handler runs.
  async function waitForHandlers() {
    updateWaiting(true);
    try {
      await controls.whenIdle();
    } finally {
      updateWaiting(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (props.inert || status === "sending" || waitingRef.current) return;

    await waitForHandlers();
    const files = chosenFiles(fileFields, valuesRef.current);
    const uploadIds = uploadIdsRef.current;
    if (props.prepare && !uploadIds && Object.keys(files).length > 0) await prepareAndUpload(props.prepare, files);
    else await sendValues(uploadIds);
  }

  function restart() {
    updateValues(starting);
    controls.reset();
    setFieldErrors({});
    setFormError(undefined);
    setHoneypot("");
    setStatus("editing");
    updateUploadIds(undefined);
    setFileStatuses(new Map());
    startNewWidget();
    props.onReset?.();
  }

  const sending = status === "sending";
  const sent = status === "sent";
  const busy = sending || waitingForHandlers;

  function submitIfIdle() {
    if (busy || sent) return;
    formRef.current?.requestSubmit();
  }

  function resetIfIdle() {
    if (!busy) restart();
  }

  const hasError = Object.keys(fieldErrors).length > 0 || controls.hasDevError;

  function renderField(field: FormField) {
    const state = controls.stateOf(field);
    const name = field.control.name;
    return (
      <GridField
        key={name}
        field={state.field}
        id={field.control.id ?? `${idPrefix}-${name}`}
        value={values[name]}
        error={state.error ?? fieldErrors[name]}
        declaredField={field}
        onChange={controls.userChanged}
        inert={props.inert}
        disabled={state.disabled || sending || (isFileField(field) && !props.prepare)}
        busy={state.busy}
      />
    );
  }

  const botDetectionWidget = {
    inert: inert === true,
    run: widgetRun,
    onToken: receiveBotToken,
    onScriptError: () => updateBotProblem(BOT_SCRIPT_BLOCKED),
    onWidgetError: () => updateBotProblem(BOT_CHECK_FAILED),
    register: registerBotWidget,
  };

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      inert={sent}
      aria-hidden={sent || undefined}
      className={`np-form ${className ?? ""} ${classesFromHandle.join(" ")}`}
    >
      {formError && (
        <p role="alert" className="np-form__error">
          {formError}
        </p>
      )}
      {controls.hiddenErrors.map((message) => (
        <p key={message} role="alert" className="np-form__error">
          {message}
        </p>
      ))}
      <UploadStatuses statuses={fileStatuses} />
      <NextpressFormContext
        value={{ fields, renderField, busy, hasError, status, submit: submitIfIdle, reset: resetIfIdle, botDetectionWidget }}
      >
        {props.children}
      </NextpressFormContext>
      <Honeypot value={honeypot} onChange={setHoneypot} />
    </form>
  );
}
