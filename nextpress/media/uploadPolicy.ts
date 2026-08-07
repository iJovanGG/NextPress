// The only enforcement point for what may enter the bucket. R2 receives the
// browser's PUT directly, so nothing downstream can reject a file after this.

// Images are capped low because the worker derives every variant from what
// arrives, and a browser that cannot fit under this downscales first. Documents
// are stored as they are, so the cap is what a reader will actually be sent.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

// The worker scans every byte of an SVG for active content. A free plan gives
// it 10 ms of CPU, and a worst-case 256 KB file scans in about 3 ms.
export const MAX_SVG_BYTES = 256 * 1024;

// The browser refuses any source above 50 MB, so a higher cap would do nothing.
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

// Above this an image is a decompression bomb rather than a photo: 50MP decodes
// to roughly 150MB of bitmap.
export const MAX_PIXELS = 50_000_000;

// Extension is derived from the type, not from the filename: a name is user
// input and ".jpg" on an executable would be preserved verbatim.
const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/avif": ".avif",
  "image/svg+xml": ".svg",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "application/pdf": ".pdf",
};

export function isAllowedType(mimeType: string): boolean {
  return mimeType in ALLOWED_TYPES;
}

// What the file picker offers, so it cannot drift from what the server accepts.
export function allowedTypeList(): string[] {
  return Object.keys(ALLOWED_TYPES);
}

// Only a raster image can be resized in a canvas or by R2's transforms. SVG is
// an image by type and neither, so it is stored as it arrives.
export function isResizableImage(mimeType: string): boolean {
  return mimeType.startsWith("image/") && mimeType !== "image/svg+xml";
}

// "256KB" or "50MB": a cap under 1 MB in MB would read "0.25MB".
export function limitLabel(bytes: number): string {
  const megabyte = 1024 * 1024;
  return bytes >= megabyte ? `${bytes / megabyte}MB` : `${bytes / 1024}KB`;
}

export function maxBytesFor(mimeType: string): number {
  if (mimeType === "image/svg+xml") return MAX_SVG_BYTES;
  if (mimeType.startsWith("video/")) return MAX_VIDEO_BYTES;
  return mimeType.startsWith("image/") ? MAX_IMAGE_BYTES : MAX_DOCUMENT_BYTES;
}

// Retitles a file whose bytes are no longer the format its name claims, which
// happens whenever the browser converts before uploading.
export function filenameForType(filename: string, mimeType: string): string {
  const extension = ALLOWED_TYPES[mimeType];
  if (!extension) return filename;

  const stem = filename.replace(/\.[^./\\]+$/, "");
  if (stem === "") return filename;

  return stem + extension;
}

// The folder every object of one upload lives in. Built server-side from a uuid,
// never from the uploaded filename -- that would be a path traversal and would
// let one upload overwrite another's object. The date prefix only keeps the
// bucket browsable.
export function buildObjectPrefix(): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");

  return `${year}/${month}/${crypto.randomUUID()}`;
}

// The object the browser PUTs. Named for what it is rather than by its variant,
// so a bucket listing reads as one folder per upload.
export function canonicalKeyFor(prefix: string, mimeType: string): string {
  const extension = ALLOWED_TYPES[mimeType];
  // Unreachable through requestUpload, which rejects the type first. Throwing
  // rather than interpolating undefined into a key nothing can find later.
  if (!extension) throw new Error(`[nextpress] no extension for ${mimeType}`);

  return `${prefix}/original${extension}`;
}

// The uuid folder an object belongs to, for checking that a key a worker
// reports belongs to the upload it names.
export function prefixOf(key: string): string {
  return key.slice(0, key.lastIndexOf("/"));
}
