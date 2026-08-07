// Shape constants for the upload pipeline, read by both the browser and the
// server.

// Convert to WebP when the browser has to shrink an oversized image.
export const convertImagesToWebp = true;

// Longest edge of each derivative. "full" bounds the canonical object itself,
// which is what the browser falls back to shrinking when a file is too large.
export const VARIANT_BOUNDS = {
  full: 2560,
  large: 1200,
  thumb: 400,
} as const;

export type VariantLabel = keyof typeof VARIANT_BOUNDS;

// The canonical object -- stored in `media.key`, not in `media.variants`.
export const CANONICAL_VARIANT: VariantLabel = "full";

// What canvas can safely re-encode. A GIF would lose its animation, an SVG has
// no raster form, and AVIF already beats WebP.
export const PREPROCESSABLE_TYPES = new Set(["image/jpeg", "image/png"]);

// What the browser may shrink over its cap: a canvas returns a PNG for a GIF or an AVIF.
export const SHRINKABLE_TYPES = new Set([...PREPROCESSABLE_TYPES, "image/webp"]);

// The ceiling on what the browser will try to decode at all; a larger source
// OOMs the tab. The per-type caps in uploadPolicy bound what is sent.
export const MAX_SOURCE_BYTES = 50 * 1024 * 1024;

// How long a presigned PUT stays valid, and so how long an absent object may
// still be arriving. The sweep's cutoff and schedule are both derived from it.
export const UPLOAD_EXPIRY_SECONDS = 120;

// Every size a file can have, smallest first.
export const VARIANT_LABELS: string[] = Object.entries(VARIANT_BOUNDS)
  .sort(([, a], [, b]) => a - b)
  .map(([label]) => label);
