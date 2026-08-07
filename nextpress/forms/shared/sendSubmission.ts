import { isRecord } from "NextPress/helpers/isRecord";
import type { UploadTicket } from "NextPress/media/uploadTicket";
import type { FieldErrors } from "./formChecks";

export interface SubmissionPayload {
  formId?: number;
  // The checked values of the fields that a submission carries.
  values: Record<string, unknown>;
  // The value of the hidden input that only bots fill.
  honeypot: string;
  // The IANA time zone of the browser, such as "Europe/Berlin". The form always sends it, and a datetime value is local to it.
  timeZone?: string;
  // The token of the Turnstile widget. It is absent when bot detection is off for the form.
  botToken?: string;
}

type SendFailure = { ok: false; error?: string; fieldErrors?: FieldErrors };

export type SubmitResult = { ok: true } | SendFailure;

// The upload tickets of each file field, by field name, in the order of its files.
export type PrepareResult = { ok: true; tickets: Record<string, UploadTicket[]> } | SendFailure;

// The payload of a prepare has a list of file descriptions as the value of each file field.
export type PrepareAction = (payload: SubmissionPayload) => Promise<PrepareResult>;

export type SubmitAction = (payload: SubmissionPayload) => Promise<SubmitResult>;

const SEND_FAILED = "The form could not be sent.";

const FAILED: SendFailure = { ok: false, error: SEND_FAILED };

function fieldErrorsOf(value: unknown): FieldErrors | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).filter(([, message]) => typeof message === "string");
  return entries.length > 0 ? (Object.fromEntries(entries) as FieldErrors) : undefined;
}

// A failure with no message the form can show becomes the fixed failure text.
function failureOf(answer: unknown): SendFailure {
  if (!isRecord(answer)) return FAILED;

  const error = typeof answer.error === "string" && answer.error !== "" ? answer.error : undefined;
  const fieldErrors = fieldErrorsOf(answer.fieldErrors);
  if (!error && !fieldErrors) return FAILED;

  return { ok: false, error, fieldErrors };
}

function postJson(target: string, payload: SubmissionPayload): Promise<Response> {
  return fetch(target, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    credentials: "same-origin",
  });
}

async function postSubmission(target: string, payload: SubmissionPayload): Promise<SubmitResult> {
  try {
    const response = await postJson(target, payload);
    if (response.ok) return { ok: true };
    return failureOf(await response.json());
  } catch {
    return FAILED;
  }
}

async function postPrepare(target: string, payload: SubmissionPayload): Promise<PrepareResult> {
  try {
    const response = await postJson(target, payload);
    const answer: unknown = await response.json();
    if (response.ok && isRecord(answer) && isRecord(answer.tickets)) {
      return { ok: true, tickets: answer.tickets as Record<string, UploadTicket[]> };
    }
    return failureOf(answer);
  } catch {
    return FAILED;
  }
}

// A target URL as a submit action: the browser posts the payload as JSON.
export function postTo(target: string): SubmitAction {
  return (payload) => postSubmission(target, payload);
}

// A prepare URL as a prepare action: the answer carries the tickets.
export function prepareAt(target: string): PrepareAction {
  return (payload) => postPrepare(target, payload);
}

// Never throws: a failure without a message becomes the fixed failure text.
export async function sendSubmission(action: SubmitAction, payload: SubmissionPayload): Promise<SubmitResult> {
  try {
    const result = await action(payload);
    return result.ok ? result : failureOf(result);
  } catch {
    return FAILED;
  }
}

// Never throws, as sendSubmission.
export async function sendPrepare(action: PrepareAction, payload: SubmissionPayload): Promise<PrepareResult> {
  try {
    const result = await action(payload);
    return result.ok ? result : failureOf(result);
  } catch {
    return FAILED;
  }
}
