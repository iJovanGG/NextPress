import { describe, expect, test } from "vitest";
import {
  claimedTypeOf,
  folderOf,
  isCanonicalObject,
  leafOf,
  variantKey,
} from "../../scripts/workers/keys";
import { buildObjectPrefix, canonicalKeyFor } from "NextPress/media/uploadPolicy";

// The worker parses a key rather than being told what it means, because an R2
// event carries a key and nothing else. These pin that parsing against keys the
// app actually mints -- the two are in different toolchains and cannot import
// one another, so agreement has to be asserted.

describe("reading a key the app minted", () => {
  test.each([
    ["image/jpeg", ".jpg"],
    ["image/png", ".png"],
    ["image/webp", ".webp"],
    ["application/pdf", ".pdf"],
  ])("%s round-trips through the key", (mimeType, extension) => {
    const prefix = buildObjectPrefix();
    const key = canonicalKeyFor(prefix, mimeType);

    expect(key.endsWith(`/original${extension}`)).toBe(true);
    expect(folderOf(key)).toBe(prefix);
    expect(claimedTypeOf(key)).toBe(mimeType);
    expect(isCanonicalObject(key)).toBe(true);
  });
});

describe("what triggers work", () => {
  // A variant the worker wrote lands in the same folder; treating it as a new
  // upload would re-derive from it forever.
  test.each([
    "2026/09/abc/large.webp",
    "2026/09/abc/thumb.avif",
  ])("%s is not canonical", (key) => {
    expect(isCanonicalObject(key)).toBe(false);
  });
});

describe("claimedTypeOf", () => {
  test("refuses an extension the app would never mint", () => {
    expect(claimedTypeOf("2026/09/abc/original.exe")).toBeUndefined();
  });

  test("refuses a key with no extension", () => {
    expect(claimedTypeOf("2026/09/abc/original")).toBeUndefined();
  });
});

describe("folders and leaves", () => {
  test("the folder is everything above the object", () => {
    expect(folderOf("2026/09/abc/original.jpg")).toBe("2026/09/abc");
    expect(leafOf("2026/09/abc/original.jpg")).toBe("original.jpg");
  });

  test("a variant is written beside the original it came from", () => {
    const key = variantKey("2026/09/abc", "large", ".webp");

    expect(key).toBe("2026/09/abc/large.webp");
    expect(folderOf(key)).toBe("2026/09/abc");
  });
});
