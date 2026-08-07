import type { FileUploadVisibility } from "NextPress/db/schema/fileUploads";
import { presignUpload, SIZES_METADATA, UPLOAD_ID_METADATA } from "./storage";

export interface UploadTicket {
  uploadId: string;
  uploadUrl: string;
  // Signed into the URL, so the PUT must send them back exactly or R2 rejects
  // the signature.
  headers: Record<string, string>;
}

// The URL and the headers the browser's PUT must send with it.
export async function presignUploadTicket(
  key: string,
  contentType: string,
  contentLength: number,
  uploadId: string,
  sizes: string,
  visibility: FileUploadVisibility
): Promise<UploadTicket> {
  const uploadUrl = await presignUpload(key, contentType, contentLength, uploadId, sizes, visibility);
  const headers = {
    "Content-Type": contentType,
    "If-None-Match": "*",
    [`x-amz-meta-${UPLOAD_ID_METADATA}`]: uploadId,
    [`x-amz-meta-${SIZES_METADATA}`]: sizes,
  };
  return { uploadId, uploadUrl, headers };
}
