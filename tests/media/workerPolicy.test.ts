import { describe, expect, test } from "vitest";
import {
  ALLOWED_TYPES,
  isAllowedType,
  isResizableImage,
  maxBytesFor,
  UPLOAD_ID_METADATA,
  SIZES_METADATA,
} from "../../scripts/workers/policy";
import {
  isAllowedType as appIsAllowedType,
  isResizableImage as appIsResizable,
  maxBytesFor as appMaxBytesFor,
  MAX_DOCUMENT_BYTES,
  MAX_IMAGE_BYTES,
  MAX_SVG_BYTES,
  MAX_VIDEO_BYTES,
} from "NextPress/media/uploadPolicy";
import {
  UPLOAD_ID_METADATA as APP_METADATA,
  SIZES_METADATA as APP_SIZES_METADATA,
} from "NextPress/media/storage";

// scripts/workers/policy.ts is generated from these, so a mismatch means the
// generator was not re-run. Without this the two toolchains can disagree about
// the same object: the worker rejects what the app signed for, or accepts what
// the app would refuse.
//
// Regenerate with `npm run build:worker-policy`.

describe("the generated copy agrees with the app", () => {
  test("the same types are allowed", () => {
    for (const mimeType of Object.keys(ALLOWED_TYPES)) {
      expect(appIsAllowedType(mimeType)).toBe(true);
      expect(isAllowedType(mimeType)).toBe(true);
    }
  });

  test.each(["text/html", "application/x-msdownload", "image/bmp"])(
    "%s is refused by both",
    (mimeType) => {
      expect(appIsAllowedType(mimeType)).toBe(false);
      expect(isAllowedType(mimeType)).toBe(false);
    }
  );

  // R2 lowercases metadata keys, so a camelCase copy here reads undefined off
  // every object and every upload is rejected as carrying no mediaId.
  test("the metadata key matches and is lowercase", () => {
    expect(UPLOAD_ID_METADATA).toBe(APP_METADATA);
    expect(UPLOAD_ID_METADATA).toBe(UPLOAD_ID_METADATA.toLowerCase());
  });

  test("the sizes metadata key matches and is lowercase", () => {
    expect(SIZES_METADATA).toBe(APP_SIZES_METADATA);
    expect(SIZES_METADATA).toBe(SIZES_METADATA.toLowerCase());
  });

  test("the size caps match", () => {
    expect(maxBytesFor("image/jpeg")).toBe(MAX_IMAGE_BYTES);
    expect(maxBytesFor("application/pdf")).toBe(MAX_DOCUMENT_BYTES);
    expect(maxBytesFor("image/jpeg")).toBe(appMaxBytesFor("image/jpeg"));
    expect(maxBytesFor("application/pdf")).toBe(appMaxBytesFor("application/pdf"));
    expect(maxBytesFor("image/svg+xml")).toBe(MAX_SVG_BYTES);
    expect(maxBytesFor("image/svg+xml")).toBe(appMaxBytesFor("image/svg+xml"));
    expect(maxBytesFor("video/mp4")).toBe(MAX_VIDEO_BYTES);
    expect(maxBytesFor("video/webm")).toBe(appMaxBytesFor("video/webm"));
  });

  test.each(["image/jpeg", "image/svg+xml", "application/pdf", "image/webp"])(
    "%s is resizable in both or neither",
    (mimeType) => {
      expect(isResizableImage(mimeType)).toBe(appIsResizable(mimeType));
    }
  );
});
