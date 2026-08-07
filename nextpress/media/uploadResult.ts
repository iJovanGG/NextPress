import type { UploadFileData } from "NextPress/db/schema/fileUploads";
import type { MediaVariants } from "NextPress/db/schema/media";
import { filenameForType, isAllowedType, prefixOf } from "NextPress/media/uploadPolicy";

// What a verifier is allowed to say about an upload. The payload is the source
// of truth for everything the server never saw, so a leaked secret must not
// become arbitrary writes to the media table.

export interface ResultVariant {
  label: string;
  key: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
}

export type UploadResultPayload =
  | {
      uploadId: string;
      status: "ready";
      key: string;
      mimeType: string;
      size: number;
      width?: number;
      height?: number;
      variants?: ResultVariant[];
    }
  | { uploadId: string; status: "failed"; reason?: string };

export type ReadyResult = Extract<UploadResultPayload, { status: "ready" }>;

export type ParseResult =
  | { ok: true; payload: UploadResultPayload }
  | { ok: false; reason: string };

const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isUploadId(value: unknown): value is string {
  return typeof value === "string" && UPLOAD_ID.test(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

// Present means measured: a zero or a fraction is a guess, not a measurement.
function optionalDimension(value: unknown): boolean {
  return value === undefined || isPositiveInteger(value);
}

// The worker names the variants after the sizes the app signed, so any label is
// valid. Same shape the worker accepts.
export const VARIANT_LABEL = /^[a-z]+$/;

function parseVariant(raw: unknown, prefix: string): ResultVariant | string {
  if (typeof raw !== "object" || raw === null) return "a variant was not an object";

  const variant = raw as Record<string, unknown>;

  if (typeof variant.label !== "string" || !VARIANT_LABEL.test(variant.label)) {
    return `bad variant label: ${JSON.stringify(variant.label)}`;
  }
  if (typeof variant.key !== "string" || prefixOf(variant.key) !== prefix) {
    return `variant ${variant.label} is outside the upload's folder`;
  }
  if (typeof variant.mimeType !== "string" || !isAllowedType(variant.mimeType)) {
    return `variant ${variant.label} has an unsupported type`;
  }
  if (!isPositiveInteger(variant.size)) {
    return `variant ${variant.label} has no size`;
  }
  if (!optionalDimension(variant.width) || !optionalDimension(variant.height)) {
    return `variant ${variant.label} has unusable dimensions`;
  }

  return {
    label: variant.label,
    key: variant.key,
    mimeType: variant.mimeType,
    size: variant.size,
    width: variant.width as number | undefined,
    height: variant.height as number | undefined,
  };
}

// `prefix` comes from the record, never the payload: it is what stops a caller
// pointing one upload at another's objects.
export function parseUploadResult(raw: unknown, prefix: string): ParseResult {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, reason: "the body was not an object" };
  }

  const body = raw as Record<string, unknown>;

  // First: it names the record every other field is written to.
  if (!isUploadId(body.uploadId)) {
    return { ok: false, reason: "no uploadId" };
  }

  if (body.status === "failed") {
    return {
      ok: true,
      payload: {
        uploadId: body.uploadId,
        status: "failed",
        reason: typeof body.reason === "string" ? body.reason : undefined,
      },
    };
  }

  if (body.status !== "ready") {
    return { ok: false, reason: `unknown status: ${JSON.stringify(body.status)}` };
  }

  if (typeof body.key !== "string" || prefixOf(body.key) !== prefix) {
    return { ok: false, reason: "the object is outside the upload's folder" };
  }
  if (typeof body.mimeType !== "string" || !isAllowedType(body.mimeType)) {
    return { ok: false, reason: "unsupported type" };
  }
  if (!isPositiveInteger(body.size)) {
    return { ok: false, reason: "no size" };
  }
  if (!optionalDimension(body.width) || !optionalDimension(body.height)) {
    return { ok: false, reason: "unusable dimensions" };
  }

  const variants: ResultVariant[] = [];

  if (body.variants !== undefined) {
    if (!Array.isArray(body.variants)) {
      return { ok: false, reason: "variants was not a list" };
    }

    for (const raw of body.variants) {
      const parsed = parseVariant(raw, prefix);
      if (typeof parsed === "string") return { ok: false, reason: parsed };

      variants.push(parsed);
    }
  }

  return {
    ok: true,
    payload: {
      uploadId: body.uploadId,
      status: "ready",
      key: body.key,
      mimeType: body.mimeType,
      size: body.size,
      width: body.width as number | undefined,
      height: body.height as number | undefined,
      variants,
    },
  };
}

// The canonical object is `media.key`, so it is not repeated here.
export function variantsFor(list: ResultVariant[]): MediaVariants {
  const variants: MediaVariants = {};

  for (const variant of list) {
    variants[variant.label] = {
      key: variant.key,
      mimeType: variant.mimeType,
      size: variant.size,
      ...(variant.width === undefined ? {} : { width: variant.width }),
      ...(variant.height === undefined ? {} : { height: variant.height }),
    };
  }

  return variants;
}

// The file data of an upload with no media record. The name takes the extension of the verified type.
export function fileDataFor(name: string, ready: ReadyResult): UploadFileData {
  const fileData: UploadFileData = {
    name: filenameForType(name, ready.mimeType),
    mimeType: ready.mimeType,
    size: ready.size,
    key: ready.key,
  };

  if (ready.width !== undefined) fileData.width = ready.width;
  if (ready.height !== undefined) fileData.height = ready.height;
  if (ready.variants?.length) fileData.variants = variantsFor(ready.variants);

  return fileData;
}
