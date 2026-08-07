import { walkGif, type GifInfo } from "./gifWalk";
import { claimedTypeOf, folderOf, isCanonicalObject, variantKey } from "./keys";
import {
  isAllowedType,
  isResizableImage,
  MAX_PIXELS,
  maxBytesFor,
  UPLOAD_ID_METADATA,
  SIZES_METADATA,
} from "./policy";
import { parseSizes, type RequestedSize } from "./sizes";
import { SNIFF_BYTES, sniffImage, sniffVideo } from "./sniff";
import { activeSvgBytes } from "./svgSafety";
import type { R2Event, ResultVariant, UploadResult } from "./types";

// Validates what landed in the bucket, derives the variants, and hands the
// verdict to the notify worker -- the only thing that reads these bytes.
//
// A rejection deletes the folder before reporting: the app's failure path
// touches no objects, so cleanup belongs to whoever held the bucket.

interface Env {
  MEDIA_BUCKET: R2Bucket;
  // The private bucket, and its name: an event names its bucket but a binding does not.
  PRIVATE_BUCKET?: R2Bucket;
  PRIVATE_BUCKET_NAME?: string;
  RESULTS: Queue<UploadResult>;
  // Absent unless the account has R2 transforms; an upload then succeeds with
  // no derivatives.
  IMAGES?: ImagesBinding;
}

// One format per label, because a variant is stored under its label alone and a
// second format would only overwrite the first.
const OUTPUT_TYPE = "image/webp" as const;
const OUTPUT_EXTENSION = ".webp";

// Without this the binding encodes losslessly, which makes a downscaled variant
// larger than the original it was derived from.
const OUTPUT_QUALITY = 82;

// The binding takes a stream, and an object's body can only be read once.
function streamOf(bytes: ArrayBuffer): ReadableStream<Uint8Array> {
  return new Response(bytes).body!;
}

const UPLOAD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function failure(uploadId: string, reason: string): UploadResult {
  return { uploadId, status: "failed", reason };
}

// The folder is the upload, so this also takes variants written before the
// failure was noticed.
async function deleteFolder(bucket: R2Bucket, folder: string): Promise<void> {
  let cursor: string | undefined;

  do {
    const listed = await bucket.list({ prefix: `${folder}/`, cursor });
    await Promise.all(listed.objects.map((object) => bucket.delete(object.key)));

    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

// Dimensions are optional in the result payload, so a variant that cannot be
// measured is still reported -- the bytes are already in the bucket.
async function measure(
  images: ImagesBinding,
  bytes: ArrayBuffer
): Promise<{ width?: number; height?: number }> {
  try {
    const info = await images.info(streamOf(bytes));
    return "width" in info ? { width: info.width, height: info.height } : {};
  } catch {
    return {};
  }
}

async function deriveVariants(
  env: Env,
  folder: string,
  source: R2ObjectBody,
  longestEdge: number,
  requested: RequestedSize[]
): Promise<ResultVariant[]> {
  if (!env.IMAGES || requested.length === 0) return [];

  const variants: ResultVariant[] = [];

  // Drained once and kept: a body is a stream, so every transform after the
  // first needs a new stream over these same bytes.
  const bytes = await source.arrayBuffer();

  for (const { label, size: bound } of requested) {
    // No upscaling, so a 300px image is canonical-only.
    if (longestEdge <= bound) continue;

    // Sequential, since each transform holds a decoded image in memory.
    const transformed = await env.IMAGES.input(streamOf(bytes))
      .transform({ width: bound, height: bound, fit: "scale-down" })
      .output({ format: OUTPUT_TYPE, quality: OUTPUT_QUALITY })
      .then((result) => result.response());

    const derived = await transformed.arrayBuffer();
    const key = variantKey(folder, label, OUTPUT_EXTENSION);

    await env.MEDIA_BUCKET.put(key, derived, {
      httpMetadata: { contentType: OUTPUT_TYPE },
    });

    // Measured rather than assumed: scale-down fits the bound to the longest
    // edge, so neither dimension is known from the bound alone.
    const dimensions = await measure(env.IMAGES, derived);

    variants.push({
      label,
      key,
      mimeType: OUTPUT_TYPE,
      size: derived.byteLength,
      ...dimensions,
    });
  }

  return variants;
}

// A ranged read: a file is never read whole to learn its format.
async function startOf(bucket: R2Bucket, key: string): Promise<Uint8Array | null> {
  const object = await bucket.get(key, { range: { offset: 0, length: SNIFF_BYTES } });
  return object ? new Uint8Array(await object.arrayBuffer()) : null;
}

function vanished(uploadId: string, key: string): UploadResult {
  return failure(uploadId, `${key} disappeared mid-verification`);
}

// An SVG that someone opens as a page runs its scripts, so one that has any fails.
async function activeSvgFailure(bucket: R2Bucket, key: string, uploadId: string): Promise<UploadResult | null> {
  const svg = await bucket.get(key);
  if (!svg) return vanished(uploadId, key);

  const active = activeSvgBytes(new Uint8Array(await svg.arrayBuffer()));
  return active ? failure(uploadId, `${key} has ${active}`) : null;
}

async function videoFailure(
  bucket: R2Bucket,
  key: string,
  claimed: string,
  uploadId: string
): Promise<UploadResult | null> {
  const start = await startOf(bucket, key);
  if (!start) return vanished(uploadId, key);

  const sniffed = sniffVideo(start);
  if (!sniffed) return failure(uploadId, `${key} is not a recognised video`);
  if (sniffed.mimeType !== claimed) return failure(uploadId, `${key} is ${sniffed.mimeType}, not ${claimed}`);

  return null;
}

// Every frame is kept. Null means the GIF stays: there is no binding, or the conversion failed.
async function convertToWebp(images: ImagesBinding | undefined, gif: ArrayBuffer): Promise<ArrayBuffer | null> {
  if (!images) return null;

  try {
    const result = await images.input(streamOf(gif)).output({ format: OUTPUT_TYPE, quality: OUTPUT_QUALITY });
    const converted = await result.response().arrayBuffer();

    // A reply that is not a WebP must never replace the GIF.
    return sniffImage(new Uint8Array(converted))?.mimeType === OUTPUT_TYPE ? converted : null;
  } catch (cause) {
    console.warn("[nextpress] gif conversion failed, the gif stays", cause);
    return null;
  }
}

// The new name is not canonical, so the write starts no second run.
async function storeWebp(env: Env, key: string, webp: ArrayBuffer): Promise<string> {
  const webpKey = variantKey(folderOf(key), "full", OUTPUT_EXTENSION);

  await env.MEDIA_BUCKET.put(webpKey, webp, { httpMetadata: { contentType: OUTPUT_TYPE } });
  await env.MEDIA_BUCKET.delete(key);

  return webpKey;
}

// The size is the GIF header's, whichever file is kept.
function readyGif(uploadId: string, key: string, mimeType: string, size: number, gif: GifInfo): UploadResult {
  return { uploadId, status: "ready", key, mimeType, size, width: gif.width, height: gif.height, variants: [] };
}

// A GIF is read whole, since only a walk of every block counts its frames.
async function verifyGif(env: Env, key: string, uploadId: string): Promise<UploadResult> {
  const file = await env.MEDIA_BUCKET.get(key);
  if (!file) return vanished(uploadId, key);

  const buffer = await file.arrayBuffer();
  const gif = walkGif(new Uint8Array(buffer));
  if (!gif) return failure(uploadId, `${key} is not a valid GIF`);

  // The transform limit for an animation counts every frame.
  const total = gif.frames * gif.width * gif.height;
  if (total > MAX_PIXELS) {
    return failure(uploadId, `${key} has ${total} pixels in ${gif.frames} frames, above ${MAX_PIXELS}`);
  }

  const webp = await convertToWebp(env.IMAGES, buffer);

  // The smaller file wins, so a conversion never makes the upload bigger.
  if (!webp || webp.byteLength >= buffer.byteLength) {
    return readyGif(uploadId, key, "image/gif", buffer.byteLength, gif);
  }

  const webpKey = await storeWebp(env, key, webp);

  return readyGif(uploadId, webpKey, OUTPUT_TYPE, webp.byteLength, gif);
}

// Null means the object is gone, which a repeated event finds after a GIF was converted.
async function verify(env: Env, key: string): Promise<UploadResult | null> {
  const folder = folderOf(key);

  // Signed into the object at presign time; the event names nothing else.
  const head = await env.MEDIA_BUCKET.head(key);
  if (!head) return null;

  const uploadId = head.customMetadata?.[UPLOAD_ID_METADATA] ?? "";
  if (!UPLOAD_ID_PATTERN.test(uploadId)) {
    return failure("", `${key} carries no uploadId`);
  }

  const claimed = claimedTypeOf(key);
  if (!claimed || !isAllowedType(claimed)) {
    return failure(uploadId, `${key} has no recognised extension`);
  }

  if (head.size > maxBytesFor(claimed)) {
    return failure(uploadId, `${key} is larger than its type allows`);
  }

  if (claimed === "image/svg+xml") {
    const failed = await activeSvgFailure(env.MEDIA_BUCKET, key, uploadId);
    if (failed) return failed;
  }

  if (claimed.startsWith("video/")) {
    const failed = await videoFailure(env.MEDIA_BUCKET, key, claimed, uploadId);
    if (failed) return failed;
  }

  // A document is stored as it arrives, so its own type is the verdict.
  if (!isResizableImage(claimed)) {
    return {
      uploadId,
      status: "ready",
      key,
      mimeType: claimed,
      size: head.size,
      variants: [],
    };
  }

  // Signed by the app like the id, so a value that does not parse is a bug on
  // its side. Read before any bytes are.
  const requested = parseSizes(head.customMetadata?.[SIZES_METADATA]);
  if (!requested.ok) return failure(uploadId, `${key}: ${requested.reason}`);

  const start = await startOf(env.MEDIA_BUCKET, key);
  if (!start) return vanished(uploadId, key);

  const sniffed = sniffImage(start);
  if (!sniffed) return failure(uploadId, `${key} is not a recognised image`);

  // The extension came from what the browser claimed; the bytes decide.
  if (sniffed.mimeType !== claimed) {
    return failure(uploadId, `${key} is ${sniffed.mimeType}, not ${claimed}`);
  }

  if (sniffed.mimeType === "image/gif") return verifyGif(env, key, uploadId);

  const width = sniffed.width;
  const height = sniffed.height;

  // Parsed, never decoded: decoding a decompression bomb is the attack.
  if (width && height && width * height > MAX_PIXELS) {
    return failure(uploadId, `${key} exceeds ${MAX_PIXELS} pixels`);
  }

  const longestEdge = Math.max(width ?? 0, height ?? 0);

  // Read only once every header-only check has passed.
  const full = await env.MEDIA_BUCKET.get(key);
  if (!full) return vanished(uploadId, key);

  const variants = await deriveVariants(env, folder, full, longestEdge, requested.sizes);

  return {
    uploadId,
    status: "ready",
    key,
    mimeType: sniffed.mimeType,
    size: head.size,
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
    variants,
  };
}

// The bucket that sent the event. Only an event that names the private bucket leaves the media bucket.
function bucketOfEvent(env: Env, event: R2Event): R2Bucket {
  const { PRIVATE_BUCKET, PRIVATE_BUCKET_NAME } = env;
  if (!PRIVATE_BUCKET || !PRIVATE_BUCKET_NAME) return env.MEDIA_BUCKET;
  if (event.bucket !== PRIVATE_BUCKET_NAME) return env.MEDIA_BUCKET;
  return PRIVATE_BUCKET;
}

export default {
  async queue(batch: MessageBatch<R2Event>, workerEnv: Env): Promise<void> {
    for (const message of batch.messages) {
      // Every read, write and delete of the event goes through MEDIA_BUCKET, so it stays in the bucket of the event.
      const env = { ...workerEnv, MEDIA_BUCKET: bucketOfEvent(workerEnv, message.body) };
      const key = message.body.object?.key;

      // A variant this worker wrote would otherwise be processed forever.
      if (!key || !isCanonicalObject(key)) {
        message.ack();
        continue;
      }

      try {
        const result = await verify(env, key);

        // Cleanup here would delete the converted file.
        if (!result) {
          console.warn(`[nextpress] ${key} is not in the bucket`);
          message.ack();
          continue;
        }

        // Cleanup is this worker's: the app's failure path touches no objects.
        if (result.status === "failed") {
          await deleteFolder(env.MEDIA_BUCKET, folderOf(key));
          console.warn(`[nextpress] rejected ${key}: ${result.reason}`);
        }

        // Nothing to tell the app about an object it never recorded.
        if (result.uploadId !== "") await env.RESULTS.send(result);

        message.ack();
      } catch (cause) {
        // An exhausted transform or a timed-out bucket is not a verdict.
        console.error(`[nextpress] ${key} threw`, cause);
        message.retry();
      }
    }
  },
};
