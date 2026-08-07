import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { PickedMedia } from "NextPress/media/pickedMedia";

const BASE = "https://media.test";

function picked(sizes: Partial<PickedMedia["sizes"]> = {}): PickedMedia {
  return {
    mediaId: 4,
    filename: "cat.jpg",
    mimeType: "image/jpeg",
    size: 1000,
    alt: null,
    sizes: {
      full: { key: "uploads/a/full.jpg", width: 2000, height: 1000 },
      ...sizes,
    },
  };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_BASE_URL", `${BASE}/`);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test("url gives the public address plus the key of each size", () => {
  const media = new NextpressMedia(
    picked({
      large: { key: "uploads/a/large.webp", width: 1200 },
      thumb: { key: "uploads/a/thumb.webp", width: 300 },
    })
  );

  expect(media.url("full")).toBe(`${BASE}/uploads/a/full.jpg`);
  expect(media.url("large")).toBe(`${BASE}/uploads/a/large.webp`);
  expect(media.url("thumb")).toBe(`${BASE}/uploads/a/thumb.webp`);
});

test("url gives the full size by default", () => {
  expect(new NextpressMedia(picked()).url()).toBe(`${BASE}/uploads/a/full.jpg`);
});

test("a missing size falls back to full", () => {
  expect(new NextpressMedia(picked()).url("thumb")).toBe(`${BASE}/uploads/a/full.jpg`);
});

test("a value with no media id works too", () => {
  const { filename, mimeType, size, alt, sizes } = picked();

  expect(new NextpressMedia({ filename, mimeType, size, alt, sizes }).url()).toBe(
    `${BASE}/uploads/a/full.jpg`
  );
});

test("srcset lists every size that has a width", () => {
  const media = new NextpressMedia(
    picked({
      large: { key: "uploads/a/large.webp", width: 1200, height: 600 },
      thumb: { key: "uploads/a/thumb.webp", width: 300, height: 150 },
    })
  );

  expect(media.srcset()).toBe(
    `${BASE}/uploads/a/full.jpg 2000w, ${BASE}/uploads/a/large.webp 1200w, ${BASE}/uploads/a/thumb.webp 300w`
  );
});

test("srcset leaves out a size with no width", () => {
  const media = new NextpressMedia(
    picked({
      large: { key: "uploads/a/large.webp" },
      thumb: { key: "uploads/a/thumb.webp", width: 300 },
    })
  );

  expect(media.srcset()).toBe(`${BASE}/uploads/a/full.jpg 2000w, ${BASE}/uploads/a/thumb.webp 300w`);
});

test("srcset is empty when no size has a width", () => {
  const media = new NextpressMedia(
    picked({ full: { key: "uploads/a/doc.pdf" }, thumb: { key: "uploads/a/thumb.webp" } })
  );

  expect(media.srcset()).toBe("");
});

test("a size of any label gives its URL and joins the srcset", () => {
  const media = new NextpressMedia(picked({ medium: { key: "uploads/a/medium.webp", width: 800 } }));

  expect(media.url("medium")).toBe(`${BASE}/uploads/a/medium.webp`);
  expect(media.srcset()).toBe(`${BASE}/uploads/a/full.jpg 2000w, ${BASE}/uploads/a/medium.webp 800w`);
});
