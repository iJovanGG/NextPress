import { describe, expect, test } from "vitest";
import {
  allowedTypeList,
  buildObjectPrefix,
  canonicalKeyFor,
  filenameForType,
  isAllowedType,
  isResizableImage,
  limitLabel,
  maxBytesFor,
  MAX_DOCUMENT_BYTES,
  MAX_IMAGE_BYTES,
  MAX_SVG_BYTES,
  MAX_VIDEO_BYTES,
  prefixOf,
} from "NextPress/media/uploadPolicy";

describe("what may be uploaded", () => {
  test.each(["image/jpeg", "image/png", "image/webp", "application/pdf"])(
    "%s is allowed",
    (type) => {
      expect(isAllowedType(type)).toBe(true);
    }
  );

  test.each(["text/html", "application/x-msdownload", "image/bmp", ""])(
    "%s is refused",
    (type) => {
      expect(isAllowedType(type)).toBe(false);
    }
  );

  test("the picker is offered exactly what the server accepts", () => {
    expect(allowedTypeList().every(isAllowedType)).toBe(true);
  });
});

describe("size caps", () => {
  test("images are capped lower than documents", () => {
    expect(maxBytesFor("image/jpeg")).toBe(MAX_IMAGE_BYTES);
    expect(maxBytesFor("application/pdf")).toBe(MAX_DOCUMENT_BYTES);
    expect(MAX_IMAGE_BYTES).toBeLessThan(MAX_DOCUMENT_BYTES);
  });

  // The worker scans every byte of an SVG within the CPU limit of a free plan.
  test("an svg has its own cap, lower than an image", () => {
    expect(maxBytesFor("image/svg+xml")).toBe(MAX_SVG_BYTES);
    expect(MAX_SVG_BYTES).toBe(256 * 1024);
    expect(MAX_SVG_BYTES).toBeLessThan(MAX_IMAGE_BYTES);
  });
});

describe("the label of a size limit", () => {
  test.each([
    [256 * 1024, "256KB"],
    [5 * 1024 * 1024, "5MB"],
    [50 * 1024 * 1024, "50MB"],
  ])("%i bytes is %s", (bytes, label) => {
    expect(limitLabel(bytes)).toBe(label);
  });
});

describe("video caps", () => {
  test.each(["video/mp4", "video/webm"])("%s has the video cap of 50 MB", (type) => {
    expect(maxBytesFor(type)).toBe(MAX_VIDEO_BYTES);
    expect(MAX_VIDEO_BYTES).toBe(50 * 1024 * 1024);
  });

  test("a quicktime video is not allowed", () => {
    expect(isAllowedType("video/quicktime")).toBe(false);
  });

  test("a video is not resizable", () => {
    expect(isResizableImage("video/mp4")).toBe(false);
  });
});

describe("what can be shrunk", () => {
  test.each(["image/jpeg", "image/png", "image/webp", "image/avif"])(
    "%s is resizable",
    (type) => {
      expect(isResizableImage(type)).toBe(true);
    }
  );

  // Neither has a raster form a canvas could redraw.
  test.each(["image/svg+xml", "application/pdf"])(
    "%s is not resizable",
    (type) => {
      expect(isResizableImage(type)).toBe(false);
    }
  );
});

describe("object keys", () => {
  test("a prefix is dated and unique", () => {
    const first = buildObjectPrefix();
    const second = buildObjectPrefix();

    expect(first).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]{36}$/);
    expect(first).not.toBe(second);
  });

  test("the canonical object sits in the prefix under its type's extension", () => {
    expect(canonicalKeyFor("2026/09/abc", "image/jpeg")).toBe(
      "2026/09/abc/original.jpg"
    );
    expect(canonicalKeyFor("2026/09/abc", "application/pdf")).toBe(
      "2026/09/abc/original.pdf"
    );
  });

  // Interpolating an undefined extension would mint a key nothing can find.
  test("an unmapped type throws rather than minting a bad key", () => {
    expect(() => canonicalKeyFor("2026/09/abc", "text/html")).toThrow();
  });

  test("a key's prefix is what it was built from", () => {
    const prefix = buildObjectPrefix();

    expect(prefixOf(canonicalKeyFor(prefix, "image/png"))).toBe(prefix);
    expect(prefixOf("2026/09/abc/large.webp")).toBe("2026/09/abc");
  });
});

describe("renaming to match the bytes", () => {
  test("the extension follows the type, not the claim", () => {
    expect(filenameForType("holiday.jpeg", "image/webp")).toBe("holiday.webp");
  });

  test("a name with no stem is left alone", () => {
    expect(filenameForType(".jpg", "image/webp")).toBe(".jpg");
  });

  test("an unmapped type leaves the name alone", () => {
    expect(filenameForType("thing.bin", "text/html")).toBe("thing.bin");
  });
});
