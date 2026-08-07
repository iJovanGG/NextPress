import { createFileUpload } from "NextPress/db/queries/fileUploads";
import type { FileUploadVisibility } from "NextPress/db/schema/fileUploads";
import { cleanFileName, type FileChoice } from "NextPress/components/input-controls/basicValidators";
import { canonicalKeyFor } from "NextPress/media/uploadPolicy";
import { presignUploadTicket, type UploadTicket } from "NextPress/media/uploadTicket";

// Lowercase segments joined by single slashes, so a location cannot leave its place in the bucket.
const UPLOAD_LOCATION = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/;

// What a type may hold: lowercase letters, digits, "-" and ":".
const UPLOAD_TYPE = /^[a-z0-9:-]+$/;

// A developer error, so it throws and never reaches the visitor as a field error.
// `subject` names the thing that has the setup, for the message.
export function assertUploadSetup(setup: { uploadLocation: string; uploadType: string }, subject: string): void {
  if (!UPLOAD_LOCATION.test(setup.uploadLocation)) {
    throw new Error(`[nextpress] ${subject} has an unsafe upload location`);
  }
  if (!UPLOAD_TYPE.test(setup.uploadType)) {
    throw new Error(`[nextpress] ${subject} has an unsafe upload type`);
  }
  if (setup.uploadType === "media") {
    throw new Error(`[nextpress] ${subject} can not use the upload type "media"`);
  }
}

// "medium=640,large=1280", or empty when there are no variants.
function sizesOf(sizeVariants: Record<string, number> | undefined): string {
  const variants = Object.entries(sizeVariants ?? {});
  return variants.map(([label, edge]) => `${label}=${edge}`).join(",");
}

export interface PresignFileInput {
  file: FileChoice;
  // The folder prefix of the upload, in the bucket of the visibility.
  uploadLocation: string;
  // What the commit names to find the upload, for example `jobs:cv`.
  scope: string;
  // Never `media`, which is the type of the media library.
  uploadType: string;
  // Defaults to public.
  visibility?: FileUploadVisibility;
  // Seconds from now to the commit deadline.
  validTime: number;
  // Variant label to longest edge in pixels. Absent means no variants.
  sizeVariants?: Record<string, number>;
}

// Writes the upload record, and returns the URL and the headers of the browser PUT.
// The upload stays pending when the signing fails, and the stranded sweep removes it.
export async function presignFile(input: PresignFileInput): Promise<UploadTicket> {
  assertUploadSetup(input, "the upload");

  const { file, uploadLocation, visibility = "public" } = input;
  const key = canonicalKeyFor(`${uploadLocation}/${crypto.randomUUID()}`, file.type);
  const validUntil = new Date(Date.now() + input.validTime * 1000);

  const uploadId = await createFileUpload({
    key,
    scope: input.scope,
    name: cleanFileName(file.name),
    validUntil,
    uploadType: input.uploadType,
    visibility,
  });
  return presignUploadTicket(key, file.type, file.size, uploadId, sizesOf(input.sizeVariants), visibility);
}
