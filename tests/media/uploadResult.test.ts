import { describe, expect, test } from "vitest";
import {
  parseUploadResult,
  variantsFor,
  type ResultVariant,
} from "NextPress/media/uploadResult";

const PREFIX = "2026/09/abc";
const UPLOAD_ID = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

function ready(overrides: Record<string, unknown> = {}) {
  return {
    uploadId: UPLOAD_ID,
    status: "ready",
    key: `${PREFIX}/original.jpg`,
    mimeType: "image/jpeg",
    size: 5000,
    width: 800,
    height: 600,
    ...overrides,
  };
}

function variant(overrides: Record<string, unknown> = {}) {
  return {
    label: "large",
    key: `${PREFIX}/large.webp`,
    mimeType: "image/webp",
    size: 2000,
    width: 400,
    height: 300,
    ...overrides,
  };
}

describe("a well-formed result", () => {
  test("is accepted", () => {
    const parsed = parseUploadResult(ready(), PREFIX);

    expect(parsed).toMatchObject({
      ok: true,
      payload: { uploadId: UPLOAD_ID, status: "ready", mimeType: "image/jpeg" },
    });
  });

  test("carries its variants through", () => {
    const parsed = parseUploadResult(
      ready({ variants: [variant()] }),
      PREFIX
    );

    expect(parsed.ok && parsed.payload.status === "ready" && parsed.payload.variants)
      .toHaveLength(1);
  });

  // The worker decides the labels from the upload's metadata, so the app takes
  // whatever it reports.
  test("accepts a variant label the app has no setting for", () => {
    const parsed = parseUploadResult(
      ready({ variants: [variant({ label: "hero", key: `${PREFIX}/hero.webp` })] }),
      PREFIX
    );

    expect(parsed.ok).toBe(true);
  });

  // Transforms are optional, so an install without them reports a working
  // upload that simply has no derivatives.
  test("is accepted with no variants at all", () => {
    const parsed = parseUploadResult(ready(), PREFIX);

    expect(parsed.ok && parsed.payload.status === "ready" && parsed.payload.variants)
      .toEqual([]);
  });

  test("dimensions may be absent", () => {
    const parsed = parseUploadResult(
      ready({ width: undefined, height: undefined }),
      PREFIX
    );

    expect(parsed.ok).toBe(true);
  });
});

describe("the prefix check", () => {
  // The defence against a leaked secret: a caller must not be able to point one
  // upload at objects belonging to another.
  test("refuses a canonical key outside the upload's folder", () => {
    const parsed = parseUploadResult(
      ready({ key: "2026/09/somebody-else/original.jpg" }),
      PREFIX
    );

    expect(parsed).toEqual({
      ok: false,
      reason: "the object is outside the upload's folder",
    });
  });

  test("refuses a variant key outside the upload's folder", () => {
    const parsed = parseUploadResult(
      ready({
        variants: [variant({ key: "2026/09/somebody-else/large.webp" })],
      }),
      PREFIX
    );

    expect(parsed.ok).toBe(false);
  });

  // A prefix that merely starts the same is a different folder.
  test("refuses a sibling folder with the same opening", () => {
    const parsed = parseUploadResult(
      ready({ key: `${PREFIX}-other/original.jpg` }),
      PREFIX
    );

    expect(parsed.ok).toBe(false);
  });
});

describe("refusals", () => {
  test.each([
    ["a missing uploadId", ready({ uploadId: undefined })],
    ["an uploadId that is not a uuid", ready({ uploadId: "7" })],
    ["an unknown status", ready({ status: "maybe" })],
    ["an unsupported type", ready({ mimeType: "text/html" })],
    ["a zero size", ready({ size: 0 })],
    ["a fractional size", ready({ size: 1.5 })],
    ["a negative dimension", ready({ width: -1 })],
    ["a fractional dimension", ready({ height: 10.5 })],
    ["variants that are not a list", ready({ variants: {} })],
    ["an upper case variant label", ready({ variants: [variant({ label: "Large" })] })],
    ["a variant label with a path", ready({ variants: [variant({ label: "../large" })] })],
    ["an empty variant label", ready({ variants: [variant({ label: "" })] })],
    ["a variant with no size", ready({ variants: [variant({ size: 0 })] })],
    ["a variant of an unsupported type", ready({ variants: [variant({ mimeType: "text/html" })] })],
  ])("%s is refused", (_label, body) => {
    expect(parseUploadResult(body, PREFIX).ok).toBe(false);
  });

  test.each([null, "a string"])("%s is refused", (body) => {
    expect(parseUploadResult(body, PREFIX).ok).toBe(false);
  });
});

describe("a failure result", () => {
  test("needs nothing but an uploadId", () => {
    const parsed = parseUploadResult({ uploadId: UPLOAD_ID, status: "failed" }, PREFIX);

    expect(parsed).toMatchObject({
      ok: true,
      payload: { uploadId: UPLOAD_ID, status: "failed" },
    });
  });

  test("still needs a valid uploadId", () => {
    expect(parseUploadResult({ status: "failed" }, PREFIX).ok).toBe(false);
  });
});

describe("variantsFor", () => {
  test("keys by label and drops absent dimensions", () => {
    const list: ResultVariant[] = [
      { label: "large", key: "k1", mimeType: "image/webp", size: 10, width: 4, height: 3 },
      { label: "thumb", key: "k2", mimeType: "image/webp", size: 5 },
    ];

    expect(variantsFor(list)).toEqual({
      large: { key: "k1", mimeType: "image/webp", size: 10, width: 4, height: 3 },
      thumb: { key: "k2", mimeType: "image/webp", size: 5 },
    });
  });
});
