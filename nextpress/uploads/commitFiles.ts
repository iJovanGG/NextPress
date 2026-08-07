import type { DbExecutor } from "NextPress/db/client";
import { commitUploadedFiles, lockFileUploadsForUpdate } from "NextPress/db/queries/fileUploads";
import type { FileUploadControlConfig } from "NextPress/components/input-controls/types";
import type { StoredFile } from "NextPress/forms/shared/formTypes";
import { committedFilesOf, TOO_LATE } from "./commitFormFiles";
import { validateFileUploads } from "./validateFileUploads";

export interface CommitFilesInput {
  uploadIds: string[];
  // The scope that the uploads were presigned with.
  scope: string;
  rules: Pick<FileUploadControlConfig, "fileTypes" | "maxFileSize" | "multiple" | "maxFiles">;
}

// The files in the order of the ids, or the text for the visitor.
export type CommitFilesResult = { ok: true; files: StoredFile[] } | { ok: false; error: string };

// Locks, checks and commits the uploads of one scope in \`tx\`, with no form fields. On a failure
// the caller rolls \`tx\` back.
export async function commitFiles(input: CommitFilesInput, tx: DbExecutor): Promise<CommitFilesResult> {
  const { uploadIds, scope, rules } = input;

  const uploads = await lockFileUploadsForUpdate(uploadIds, tx);
  const problem = validateFileUploads(rules, uploadIds, uploads, scope);
  if (problem) return { ok: false, error: problem };

  const commit = await commitUploadedFiles(uploadIds, scope, tx);
  if (commit.failedIds.length > 0) return { ok: false, error: TOO_LATE };

  return { ok: true, files: committedFilesOf(uploadIds, commit.files) };
}
