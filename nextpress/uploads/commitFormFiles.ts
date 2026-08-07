import type { DbExecutor } from "NextPress/db/client";
import {
  commitUploadedFiles,
  lockFileUploadsForUpdate,
  type CommittedFile,
  type FileUpload,
} from "NextPress/db/queries/fileUploads";
import type { FieldErrors } from "NextPress/forms/shared/formChecks";
import {
  assertUploadFormName,
  fileFieldScope,
  isFileField,
  uploadIdsOf,
  type FileField,
  type UploadForm,
  type StoredFile,
} from "NextPress/forms/shared/formTypes";
import { validateFileUploads } from "./validateFileUploads";

// On success, the values with each file field as its committed files.
export type FormFilesCommit = { ok: true; values: Record<string, unknown> } | { ok: false; fieldErrors: FieldErrors };

export const TOO_LATE = "The time to send a file is over. Upload it again.";

function storedFile({ id, fileData, visibility }: CommittedFile): StoredFile {
  const file = { uploadId: id, name: fileData.name, key: fileData.key };
  return visibility === "private" ? { ...file, private: true } : file;
}

// In the order of the posted ids. The commit result has no order.
export function committedFilesOf(uploadIds: string[], files: CommittedFile[]): StoredFile[] {
  const byId = new Map(files.map((file) => [file.id, file]));
  return uploadIds.flatMap((uploadId) => {
    const file = byId.get(uploadId);
    return file ? [storedFile(file)] : [];
  });
}

function validationErrors(formName: string, fileFields: FileField[], values: Record<string, unknown>, uploads: FileUpload[]): FieldErrors {
  const fieldErrors: FieldErrors = {};
  for (const field of fileFields) {
    const uploadIds = uploadIdsOf(field, values);
    const problem = validateFileUploads(field.control, uploadIds, uploads, fileFieldScope(formName, field));
    if (problem) fieldErrors[field.control.name] = problem;
  }
  return fieldErrors;
}

// Locks, checks and commits the uploads of every file field in `tx`. On a failure the
// caller rolls `tx` back, because an earlier field can be committed already.
export async function commitFormFiles(
  form: UploadForm,
  values: Record<string, unknown>,
  tx: DbExecutor
): Promise<FormFilesCommit> {
  assertUploadFormName(form.name);
  const fileFields = form.fields.filter(isFileField);
  const allUploadIds = fileFields.flatMap((field) => uploadIdsOf(field, values));
  const uploads = await lockFileUploadsForUpdate(allUploadIds, tx);

  const fieldErrors = validationErrors(form.name, fileFields, values, uploads);
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const storedValues = { ...values };
  for (const field of fileFields) {
    const uploadIds = uploadIdsOf(field, values);
    const commit = await commitUploadedFiles(uploadIds, fileFieldScope(form.name, field), tx);
    if (commit.failedIds.length > 0) fieldErrors[field.control.name] = TOO_LATE;
    storedValues[field.control.name] = committedFilesOf(uploadIds, commit.files);
  }
  return Object.keys(fieldErrors).length > 0 ? { ok: false, fieldErrors } : { ok: true, values: storedValues };
}
