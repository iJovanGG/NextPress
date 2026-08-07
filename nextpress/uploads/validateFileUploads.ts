import { fileTypeAndSizeProblem, validateFileUpload } from "NextPress/components/input-controls/basicValidators";
import type { FileUploadControlConfig } from "NextPress/components/input-controls/types";
import type { FileUpload } from "NextPress/db/queries/fileUploads";
import type { UploadFileData } from "NextPress/db/schema/fileUploads";

type FileUploadRules = Pick<FileUploadControlConfig, "fileTypes" | "maxFileSize" | "multiple" | "maxFiles">;

function notReadyText(upload: FileUpload): string {
  const name = upload.fileData?.name;
  return name ? `The file ${name} is not ready.` : "A file is not ready. Wait or upload it again.";
}

// Checks the locked uploads of one field against its config, with the verified type and size.
// Not the deadline, which commitUploadedFiles checks, or the minimum, which validateFields checks.
export function validateFileUploads(
  rules: FileUploadRules,
  uploadIds: string[],
  uploads: FileUpload[],
  scope: string
): string | undefined {
  const countProblem = validateFileUpload(rules, uploadIds);
  if (countProblem) return countProblem;

  const byId = new Map(uploads.map((upload) => [upload.id, upload]));
  for (const uploadId of uploadIds) {
    const upload = byId.get(uploadId);
    // Another scope reads as not found, so an id of another field tells nothing.
    if (!upload || upload.scope !== scope) return "A file was not found. Upload it again.";
    if (upload.status !== "ready") return notReadyText(upload);

    // A ready upload of a scope has full file data: the result route saves it.
    const { name, mimeType, size } = upload.fileData as UploadFileData;
    const problem = fileTypeAndSizeProblem(rules, { name, type: mimeType, size });
    if (problem) return problem;
  }
  return undefined;
}
