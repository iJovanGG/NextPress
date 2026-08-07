// Shrinks an image that is over its byte cap or longer than the full size, off the main
// thread. canvas encoding blocks whatever thread it runs on, and the main thread is the
// one painting the progress indicator this work is meant to report.
//
// An image within both limits comes back as `file: null` and is uploaded untouched.

import {
  PREPROCESSABLE_TYPES,
  VARIANT_BOUNDS,
  CANONICAL_VARIANT,
} from "NextPress/media/uploadFlags";

export interface PreprocessRequest {
  file: File;
  convertToWebp: boolean;
  // The byte cap of the file's type.
  maxBytes: number;
}

export interface PreprocessedFile {
  blob: Blob;
  width: number;
  height: number;
}

export type PreprocessResponse =
  | { ok: true; file: PreprocessedFile | null }
  | { ok: false; reason: string };

// Scaled to fit within `bound`, never beyond the source size.
function scaleTo(width: number, height: number, bound: number) {
  const longest = Math.max(width, height);
  if (longest <= bound) return { width, height };

  const ratio = bound / longest;
  return {
    width: Math.round(width * ratio),
    height: Math.round(height * ratio),
  };
}

async function render(
  bitmap: ImageBitmap,
  type: string
): Promise<PreprocessedFile> {
  const size = scaleTo(
    bitmap.width,
    bitmap.height,
    VARIANT_BOUNDS[CANONICAL_VARIANT]
  );

  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no 2d context");

  context.drawImage(bitmap, 0, 0, size.width, size.height);

  const blob = await canvas.convertToBlob({ type, quality: 0.82 });

  return { blob, width: size.width, height: size.height };
}

self.onmessage = async (event: MessageEvent<PreprocessRequest>) => {
  const { file, convertToWebp, maxBytes } = event.data;

  try {
    // from-image applies the EXIF orientation during decode; without it a
    // phone photo re-encodes rotated, since canvas has no orientation of its own.
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });

    const withinSize = Math.max(bitmap.width, bitmap.height) <= VARIANT_BOUNDS[CANONICAL_VARIANT];
    if (withinSize && file.size <= maxBytes) {
      bitmap.close();
      const response: PreprocessResponse = { ok: true, file: null };
      self.postMessage(response);
      return;
    }

    const convertible = PREPROCESSABLE_TYPES.has(file.type);
    const type = convertToWebp && convertible ? "image/webp" : file.type;

    const rendered = await render(bitmap, type);
    bitmap.close();

    const response: PreprocessResponse = { ok: true, file: rendered };
    self.postMessage(response);
  } catch (cause) {
    const response: PreprocessResponse = {
      ok: false,
      reason: cause instanceof Error ? cause.message : String(cause),
    };
    self.postMessage(response);
  }
};

// Ensures the file is treated as a module, so the import above resolves.
export {};
