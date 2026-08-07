import { UPLOAD_EXPIRY_SECONDS } from "NextPress/media/uploadFlags";
import type { UploadTicket } from "NextPress/media/uploadTicket";
import type { FieldErrors } from "../shared/formChecks";

export interface UploadOutcome {
  // The upload ids of each field, in the order of its files.
  uploadIds: Record<string, string[]>;
  // One error on each field that has a failed file.
  fieldErrors: FieldErrors;
}

export type OnFileStatus = (file: File, status: string) => void;

interface FilePut {
  fieldName: string;
  file: File;
  // Missing when prepare sent fewer tickets than files.
  ticket: UploadTicket | undefined;
}

const EVENTS_URL = "/api/upload-events";

// The life of a presigned URL: after it, no verdict comes.
const VERDICT_TIMEOUT_MS = UPLOAD_EXPIRY_SECONDS * 1000;

// XHR, not fetch: only XHR reports the progress of an upload. The signed headers
// must go back as they are, or R2 refuses the PUT.
function putFile({ file, ticket }: FilePut, onStatus: OnFileStatus): Promise<boolean> {
  if (!ticket) return Promise.resolve(false);
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("PUT", ticket.uploadUrl);
    for (const [name, value] of Object.entries(ticket.headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onStatus(file, `${Math.round((event.loaded / event.total) * 100)}%`);
    };
    request.onload = () => resolve(request.status >= 200 && request.status < 300);
    request.onerror = () => resolve(false);
    request.send(file);
  });
}

function eventData(event: Event): { uploadId: string; reason?: string } {
  return JSON.parse((event as MessageEvent<string>).data);
}

// The failure reason of each upload id, or undefined for a ready one.
// shortcut: one deadline from the end of the last PUT, not one for each file; per file if a large batch needs it.
function waitForVerdicts(uploads: FilePut[], onStatus: OnFileStatus, signal: AbortSignal): Promise<Map<string, string | undefined>> {
  const byId = new Map(uploads.map((upload) => [upload.ticket!.uploadId, upload]));
  const verdicts = new Map<string, string | undefined>();

  return new Promise((resolve) => {
    const stream = new EventSource(`${EVENTS_URL}?ids=${[...byId.keys()].join(",")}`);
    const finish = () => {
      clearTimeout(timer);
      stream.close();
      for (const [uploadId, upload] of byId) {
        if (!verdicts.has(uploadId)) verdicts.set(uploadId, `The file ${upload.file.name} could not be checked. Try again.`);
      }
      resolve(verdicts);
    };
    const timer = setTimeout(finish, VERDICT_TIMEOUT_MS);
    signal.addEventListener("abort", finish);
    // A refused stream closes for good, so no verdict comes. A network drop reconnects instead.
    stream.onerror = () => {
      if (stream.readyState === EventSource.CLOSED) finish();
    };

    const settle = (uploadId: string, reason: string | undefined) => {
      const upload = byId.get(uploadId);
      if (!upload || verdicts.has(uploadId)) return;
      verdicts.set(uploadId, reason);
      onStatus(upload.file, reason ?? "Done");
      if (verdicts.size === byId.size) finish();
    };
    stream.addEventListener("ready", (event) => settle(eventData(event).uploadId, undefined));
    stream.addEventListener("failed", (event) => {
      const data = eventData(event);
      settle(data.uploadId, data.reason ?? "The upload could not be verified.");
    });
  });
}

// The prepare answers with the tickets of a field in the order of its files, so the index pairs them.
function filePutsOf(files: Record<string, File[]>, tickets: Record<string, UploadTicket[]>): FilePut[] {
  return Object.entries(files).flatMap(([fieldName, list]) =>
    list.map((file, index) => ({ fieldName, file, ticket: tickets[fieldName]?.[index] }))
  );
}

function ticketIdsOf(tickets: Record<string, UploadTicket[]>): Record<string, string[]> {
  const uploadIds: Record<string, string[]> = {};
  for (const [fieldName, list] of Object.entries(tickets)) uploadIds[fieldName] = list.map((ticket) => ticket.uploadId);
  return uploadIds;
}

function firstErrors(failures: { fieldName: string; error: string }[]): FieldErrors {
  const fieldErrors: FieldErrors = {};
  for (const { fieldName, error } of failures) fieldErrors[fieldName] ??= error;
  return fieldErrors;
}

async function putFailures(upload: FilePut, onStatus: OnFileStatus): Promise<{ fieldName: string; error: string }[]> {
  if (await putFile(upload, onStatus)) return [];
  return [{ fieldName: upload.fieldName, error: `The file ${upload.file.name} could not be uploaded.` }];
}

async function putAll(uploads: FilePut[], onStatus: OnFileStatus): Promise<FieldErrors> {
  const failures = await Promise.all(uploads.map((upload) => putFailures(upload, onStatus)));
  return firstErrors(failures.flat());
}

// All files upload at the same time, each to the URL of its own ticket. Then one
// stream waits for the verdict of the verifier on each file.
export async function uploadFiles(
  files: Record<string, File[]>,
  tickets: Record<string, UploadTicket[]>,
  onStatus: OnFileStatus,
  signal: AbortSignal
): Promise<UploadOutcome> {
  const uploads = filePutsOf(files, tickets);
  const uploadIds = ticketIdsOf(tickets);

  const putErrors = await putAll(uploads, onStatus);
  if (Object.keys(putErrors).length > 0) return { uploadIds, fieldErrors: putErrors };

  for (const upload of uploads) onStatus(upload.file, "Checking…");
  const verdicts = await waitForVerdicts(uploads, onStatus, signal);

  const failures = uploads.flatMap(({ fieldName, ticket }) => {
    const error = verdicts.get(ticket!.uploadId);
    return error ? [{ fieldName, error }] : [];
  });
  return { uploadIds, fieldErrors: firstErrors(failures) };
}
