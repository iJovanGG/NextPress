import { findFileUploadById } from "NextPress/db/queries/fileUploads";
import { isUploadId } from "NextPress/media/uploadResult";
import { presignPrivateGet } from "NextPress/media/storage";
import type { UploadFileData } from "NextPress/db/schema/fileUploads";

// The longest time that R2 accepts for a presigned URL.
export const MAX_DOWNLOAD_TTL_SECONDS = 604_800;

// A temporary URL for a committed private upload of the given type, or undefined when the upload
// does not fit. The caller decides who may ask: this checks the upload, never the user.
export async function presignPrivateDownload(
  uploadId: string,
  uploadType: string,
  ttlSeconds: number
): Promise<string | undefined> {
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > MAX_DOWNLOAD_TTL_SECONDS) {
    throw new Error(`[nextpress] the download TTL must be 1 to ${MAX_DOWNLOAD_TTL_SECONDS} seconds`);
  }
  if (!isUploadId(uploadId)) return undefined;

  const upload = await findFileUploadById(uploadId);
  if (!upload) return undefined;
  if (upload.uploadType !== uploadType) return undefined;
  if (upload.status !== "committed" || upload.visibility !== "private") return undefined;

  // A committed upload has its file data, and the key there is the stored file, which a verifier may have renamed.
  const file = upload.fileData as UploadFileData;
  return presignPrivateGet(file.key, file.name, ttlSeconds);
}
