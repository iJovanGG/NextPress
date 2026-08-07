import sharp from "sharp";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createImagesFake } from "../../scripts/dev-media/imagesFake";
import type { UploadResult } from "../../scripts/workers/types";

// Not a static import: the worker needs the Cloudflare types, which the app's
// tsconfig leaves out (`npm run check:workers` checks it).
const workerPath = "../../scripts/workers/optimise";
const { default: optimise } = (await import(/* @vite-ignore */ workerPath)) as {
  default: { queue(batch: unknown, env: unknown): Promise<void> };
};

// The worker's whole behavior, run through its queue handler. The bucket is in
// memory and the images binding is the dev fake over sharp, so variant sizes
// are real.

interface Stored {
  bytes: Uint8Array;
  customMetadata: Record<string, string>;
}

function createBucket() {
  const objects = new Map<string, Stored>();
  const reads: Array<{ range?: { offset: number; length: number } }> = [];

  return {
    objects,
    reads,
    async head(key: string) {
      const found = objects.get(key);
      return found ? { size: found.bytes.byteLength, customMetadata: found.customMetadata } : null;
    },
    async get(key: string, options?: { range?: { offset: number; length: number } }) {
      const found = objects.get(key);
      if (!found) return null;
      const range = options?.range;
      reads.push({ range });
      const bytes = range
        ? found.bytes.slice(range.offset, range.offset + range.length)
        : found.bytes;
      const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      return { arrayBuffer: async () => copy };
    },
    async put(key: string, bytes: ArrayBuffer) {
      objects.set(key, { bytes: new Uint8Array(bytes), customMetadata: {} });
    },
    async list(options: { prefix?: string }) {
      const keys = [...objects.keys()].filter((key) => key.startsWith(options.prefix ?? ""));
      return { objects: keys.map((key) => ({ key })), truncated: false, cursor: undefined };
    },
    async delete(key: string) {
      objects.delete(key);
    },
  };
}

const FOLDER = "2026/01/abc";

async function image(width: number, height: number): Promise<Uint8Array> {
  const buffer = await sharp({
    create: { width, height, channels: 3, background: "#336699" },
  })
    .png()
    .toBuffer();
  return new Uint8Array(buffer);
}

const UPLOAD_ID = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

let bucket: ReturnType<typeof createBucket>;
let results: UploadResult[];

beforeEach(() => {
  bucket = createBucket();
  results = [];
});

// `sizes` undefined leaves the header off the object.
async function upload(
  bytes: Uint8Array,
  sizes: string | undefined,
  leaf = "original.png",
  // Without an IMAGES entry the binding is absent.
  bindings: Record<string, unknown> = { IMAGES: createImagesFake() }
): Promise<UploadResult> {
  const key = `${FOLDER}/${leaf}`;
  bucket.objects.set(key, {
    bytes,
    customMetadata: { uploadid: UPLOAD_ID, ...(sizes === undefined ? {} : { sizes }) },
  });

  const env = {
    MEDIA_BUCKET: bucket,
    RESULTS: { send: async (result: UploadResult) => void results.push(result) },
    ...bindings,
  };
  const message = { body: { object: { key } }, ack: vi.fn(), retry: vi.fn() };

  await optimise.queue({ messages: [message] }, env);

  expect(message.retry).not.toHaveBeenCalled();
  expect(results).toHaveLength(1);
  return results[0];
}

function variantsOf(result: UploadResult) {
  if (result.status !== "ready") throw new Error(`expected ready, got ${result.reason}`);
  return result.variants;
}

describe("the upload id", () => {
  async function queueObject(customMetadata: Record<string, string>) {
    const key = `${FOLDER}/original.png`;
    bucket.objects.set(key, { bytes: await image(100, 100), customMetadata });
    const sent: UploadResult[] = [];
    const env = { MEDIA_BUCKET: bucket, RESULTS: { send: async (result: UploadResult) => void sent.push(result) } };

    await optimise.queue({ messages: [{ body: { object: { key } }, ack: vi.fn(), retry: vi.fn() }] }, env);
    return { key, sent };
  }

  test("an object without an upload id is rejected and nothing is reported", async () => {
    const { key, sent } = await queueObject({ sizes: "thumb=400" });

    expect(sent).toEqual([]);
    expect(bucket.objects.has(key)).toBe(false);
  });

  test("an old object that carries a media id is rejected", async () => {
    const { sent } = await queueObject({ mediaid: "5", sizes: "thumb=400" });

    expect(sent).toEqual([]);
  });

  test("an upload id that is not a uuid is rejected", async () => {
    const { sent } = await queueObject({ uploadid: "5", sizes: "thumb=400" });

    expect(sent).toEqual([]);
  });
});

describe("variants follow the sizes metadata", () => {
  test("each listed size gets a variant fitted to its bound", async () => {
    const result = await upload(await image(3000, 2000), "large=1200,thumb=400");

    const variants = variantsOf(result);
    expect(variants.map((variant) => variant.label)).toEqual(["large", "thumb"]);
    expect(variants.map((variant) => variant.width)).toEqual([1200, 400]);
    expect(bucket.objects.has(`${FOLDER}/large.webp`)).toBe(true);
    expect(bucket.objects.has(`${FOLDER}/thumb.webp`)).toBe(true);
  });

  test("a size that is not listed gets no variant", async () => {
    const result = await upload(await image(3000, 2000), "thumb=400");

    expect(variantsOf(result).map((variant) => variant.label)).toEqual(["thumb"]);
    expect(bucket.objects.has(`${FOLDER}/large.webp`)).toBe(false);
  });

  test("a size the image does not exceed gets no variant", async () => {
    const result = await upload(await image(800, 600), "large=1200,thumb=400");

    expect(variantsOf(result).map((variant) => variant.label)).toEqual(["thumb"]);
  });

  test("an empty value is ready with no variants", async () => {
    const result = await upload(await image(3000, 2000), "");

    expect(variantsOf(result)).toEqual([]);
    expect(bucket.objects.has(`${FOLDER}/original.png`)).toBe(true);
  });

  test("a document is stored as it arrives and ignores the sizes", async () => {
    const result = await upload(new Uint8Array([37, 80, 68, 70]), "not a valid value", "original.pdf");

    expect(variantsOf(result)).toEqual([]);
  });
});

describe("a sizes header the worker cannot use fails the upload", () => {
  test("a missing header", async () => {
    const result = await upload(await image(3000, 2000), undefined);

    expect(result).toMatchObject({ uploadId: UPLOAD_ID, status: "failed" });
    expect(result.status === "failed" && result.reason).toContain("sizes");
    expect(bucket.objects.size).toBe(0);
  });

  test.each([
    ["a pair without =", "large"],
    ["an upper case label", "Large=1200"],
    ["a label with a path", "../x=1200"],
    ["a size of zero", "large=0"],
    ["a size that is not whole", "large=12.5"],
    ["a size that is not a number", "large=abc"],
    ["an empty pair", "large=1200,,thumb=400"],
  ])("%s", async (_name, value) => {
    const result = await upload(await image(3000, 2000), value);

    expect(result).toMatchObject({ uploadId: UPLOAD_ID, status: "failed" });
    expect(result.status === "failed" && result.reason).toContain("sizes");
    expect(bucket.objects.size).toBe(0);
  });
});

// The smallest headers that a worker can tell apart. The rest of a real file
// is zeros: the worker must never need it.
function ascii(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0));
}

function mp4(brand: string): Uint8Array {
  const bytes = new Uint8Array(4096);
  bytes.set([0, 0, 0, 24, ...ascii("ftyp"), ...ascii(brand), 0, 0, 2, 0, ...ascii("isom")]);
  return bytes;
}

function webm(): Uint8Array {
  const bytes = new Uint8Array(4096);
  bytes.set([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84, ...ascii("webm")]);
  return bytes;
}

describe("a video is checked by its header only", () => {
  test.each([
    ["an mp4", mp4("isom"), "original.mp4"],
    ["an mp4 with another brand", mp4("mp42"), "original.mp4"],
    ["a webm", webm(), "original.webm"],
  ])("%s is ready, with no variants and no size", async (_name, bytes, leaf) => {
    const result = await upload(bytes, undefined, leaf);

    expect(result).toMatchObject({ uploadId: UPLOAD_ID, status: "ready", variants: [] });
    expect(result).not.toHaveProperty("width");
    expect(result).not.toHaveProperty("height");
    expect(bucket.objects.has(`${FOLDER}/${leaf}`)).toBe(true);
  });

  test("the type of a ready video is the claimed type", async () => {
    expect(await upload(mp4("isom"), undefined, "original.mp4")).toMatchObject({ mimeType: "video/mp4" });
  });

  test("the worker reads a few bytes of the file, never the whole file", async () => {
    await upload(mp4("isom"), undefined, "original.mp4");

    const lengths = bucket.reads.map((read) => read.range?.length ?? Infinity);

    expect(lengths.length).toBeGreaterThan(0);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(4096);
  });

  test.each([
    ["a png", async () => await image(10, 10), "original.mp4"],
    ["an avif", async () => mp4("avif"), "original.mp4"],
    ["a heic", async () => mp4("heic"), "original.mp4"],
    ["a webm", async () => webm(), "original.mp4"],
    ["an mp4", async () => mp4("isom"), "original.webm"],
    ["text", async () => new Uint8Array(ascii("not a video")), "original.webm"],
  ])("%s that claims to be another video type fails, and its folder is deleted", async (_name, make, leaf) => {
    const result = await upload(await make(), undefined, leaf);

    expect(result).toMatchObject({ uploadId: UPLOAD_ID, status: "failed" });
    expect(bucket.objects.size).toBe(0);
  });

  test("an image brand is still an avif image", async () => {
    const result = await upload(mp4("avif"), "", "original.avif");

    expect(result).toMatchObject({ status: "ready", mimeType: "image/avif" });
  });
});

describe("an svg is scanned for active content", () => {
  const clean = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><style>.a{fill:red}</style><rect class="a"/></svg>');
  const script = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

  test("a clean svg is ready, with no variants", async () => {
    const result = await upload(clean, undefined, "original.svg");

    expect(result).toMatchObject({ status: "ready", mimeType: "image/svg+xml", variants: [] });
  });

  test("an svg with a script fails, and its folder is deleted", async () => {
    const result = await upload(script, undefined, "original.svg");

    expect(result).toMatchObject({ uploadId: UPLOAD_ID, status: "failed", reason: expect.stringContaining("a script tag") });
    expect(bucket.objects.size).toBe(0);
  });
});

// Frames of a real animated GIF, one colour each.
async function stillGif(width: number, height: number): Promise<Uint8Array> {
  const background = { r: 0, g: 50, b: 100 };
  const buffer = await sharp({ create: { width, height, channels: 3, background } }).gif().toBuffer();
  return new Uint8Array(buffer);
}

async function animatedGif(width: number, height: number, frames: number): Promise<Uint8Array> {
  const pictures: Buffer[] = [];
  for (let i = 0; i < frames; i++) {
    const background = { r: (i * 60) % 256, g: 50, b: 100 };
    pictures.push(await sharp({ create: { width, height, channels: 3, background } }).png().toBuffer());
  }
  const buffer = await sharp(pictures, { join: { animated: true } })
    .gif({ delay: pictures.map(() => 100), loop: 0 })
    .toBuffer();
  return new Uint8Array(buffer);
}

interface HandGif {
  width: number;
  height: number;
  frames: number;
  trailer?: boolean;
}

// A tiny file with a large screen. Its image data is nonsense, so a decoder would fail on it.
function handGif({ width, height, frames, trailer = true }: HandGif): Uint8Array {
  const bytes = [...ascii("GIF89a"), width & 255, width >> 8, height & 255, height >> 8, 0, 0, 0];
  for (let i = 0; i < frames; i++) {
    bytes.push(0x21, 0xf9, 4, 0, 10, 0, 0, 0);
    bytes.push(0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 3, 255, 255, 255, 0);
  }
  if (trailer) bytes.push(0x3b);
  return new Uint8Array(bytes);
}

describe("a gif is walked block by block", () => {
  test("an animated gif is ready, and the stored object is not changed", async () => {
    const gif = await animatedGif(20, 10, 4);
    const result = await upload(gif, "", "original.gif", {});

    expect(result).toMatchObject({ status: "ready", key: `${FOLDER}/original.gif`, mimeType: "image/gif", width: 20, height: 10 });
    expect(bucket.objects.get(`${FOLDER}/original.gif`)?.bytes).toEqual(gif);
  });

  test("a still gif is ready", async () => {
    const result = await upload(await stillGif(20, 10), "", "original.gif", {});

    expect(result).toMatchObject({ status: "ready", mimeType: "image/gif" });
  });

  test("a gif with the old GIF87a header is ready", async () => {
    const old = handGif({ width: 5, height: 5, frames: 1 });
    old.set(ascii("GIF87a"));

    const result = await upload(old, "", "original.gif", {});

    expect(result).toMatchObject({ status: "ready", mimeType: "image/gif", width: 5, height: 5 });
  });

  test("a gif with nonsense image data is ready, because the walk never decodes it", async () => {
    const result = await upload(handGif({ width: 5, height: 5, frames: 3 }), "", "original.gif", {});

    expect(result).toMatchObject({ status: "ready", width: 5, height: 5 });
  });

  test.each([
    ["a file with no version", async () => new Uint8Array([...ascii("GIF90a"), ...handGif({ width: 5, height: 5, frames: 1 }).slice(6)])],
    ["a file cut short", async () => (await animatedGif(20, 10, 4)).slice(0, 100)],
    ["a file with no end byte", async () => handGif({ width: 5, height: 5, frames: 2, trailer: false })],
    ["a file with a broken block", async () => new Uint8Array([...handGif({ width: 5, height: 5, frames: 1 }).slice(0, 13), 0x99, 0x3b])],
    ["a file with no frame", async () => handGif({ width: 5, height: 5, frames: 0 })],
    ["a file with a screen of zero", async () => handGif({ width: 0, height: 5, frames: 1 })],
  ])("%s fails as not a valid GIF, and its folder is deleted", async (_name, make) => {
    const result = await upload(await make(), "", "original.gif");

    expect(result).toMatchObject({ uploadId: UPLOAD_ID, status: "failed", reason: expect.stringContaining("not a valid GIF") });
    expect(bucket.objects.size).toBe(0);
  });

  test("a gif above the limit in total fails with the total in the reason", async () => {
    const result = await upload(handGif({ width: 7000, height: 1000, frames: 8 }), "", "original.gif");

    expect(result).toMatchObject({ uploadId: UPLOAD_ID, status: "failed", reason: expect.stringContaining("56000000") });
    expect(bucket.objects.size).toBe(0);
  });

  test("a gif just below the limit in total is ready", async () => {
    const result = await upload(handGif({ width: 7000, height: 1000, frames: 7 }), "", "original.gif", {});

    expect(result).toMatchObject({ status: "ready" });
  });

  test("a single frame above the limit still fails", async () => {
    const result = await upload(handGif({ width: 8000, height: 8000, frames: 1 }), "", "original.gif");

    expect(result).toMatchObject({ status: "failed", reason: expect.stringContaining("64000000") });
    expect(bucket.objects.size).toBe(0);
  });
});

// Noise makes a GIF large, and the same frames are far smaller as a lossy WebP.
async function noisyGif(frames: number): Promise<Uint8Array> {
  const pictures: Buffer[] = [];
  for (let i = 0; i < frames; i++) {
    const noise = { type: "gaussian" as const, mean: 128, sigma: 30 };
    const background = { r: 128, g: 128, b: 128 };
    pictures.push(await sharp({ create: { width: 64, height: 64, channels: 3, background, noise } }).png().toBuffer());
  }
  const buffer = await sharp(pictures, { join: { animated: true } })
    .gif({ delay: pictures.map(() => 100), loop: 0 })
    .toBuffer();
  return new Uint8Array(buffer);
}

function imagesReturning(bytes: Uint8Array) {
  return {
    input: () => ({
      output: async () => ({ response: () => new Response(bytes as BodyInit) }),
    }),
  };
}

const IMAGES_THAT_THROW = {
  input: () => ({
    output: async () => {
      throw new Error("conversion failed");
    },
  }),
};

describe("a gif is converted to an animated webp", () => {
  const gifKey = `${FOLDER}/original.gif`;
  const webpKey = `${FOLDER}/full.webp`;

  test("an animated gif becomes a smaller webp with the same frames, and the gif is deleted", async () => {
    const gif = await noisyGif(6);
    const result = await upload(gif, "large=1200,thumb=400", "original.gif");

    expect(result).toMatchObject({ status: "ready", key: webpKey, mimeType: "image/webp", width: 64, height: 64, variants: [] });
    expect(result.status === "ready" && result.size).toBeLessThan(gif.byteLength);
    expect(bucket.objects.has(gifKey)).toBe(false);
    expect([...bucket.objects.keys()]).toEqual([webpKey]);

    const stored = bucket.objects.get(webpKey)!.bytes;
    expect(result.status === "ready" && result.size).toBe(stored.byteLength);
    expect(await sharp(stored, { pages: -1 }).metadata()).toMatchObject({ format: "webp", pages: 6 });
  });

  test("a still gif is converted in the same way", async () => {
    const still = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 128, g: 128, b: 128 }, noise: { type: "gaussian", mean: 128, sigma: 30 } },
    })
      .gif()
      .toBuffer();

    const result = await upload(new Uint8Array(still), "", "original.gif");

    expect(result).toMatchObject({ status: "ready", key: webpKey, mimeType: "image/webp", variants: [] });
  });

  test("the webp write starts no second run of the worker", async () => {
    await upload(await noisyGif(3), "", "original.gif");
    results.length = 0;
    const message = { body: { object: { key: webpKey } }, ack: vi.fn(), retry: vi.fn() };

    await optimise.queue({ messages: [message] }, { MEDIA_BUCKET: bucket, RESULTS: { send: async () => {} } });

    expect(message.ack).toHaveBeenCalled();
    expect(results).toEqual([]);
  });

  test("a webp that is larger than the gif is deleted, and the gif is kept", async () => {
    const gif = await animatedGif(20, 10, 4);
    const result = await upload(gif, "", "original.gif", { IMAGES: imagesReturning(new Uint8Array(gif.byteLength + 1)) });

    expect(result).toMatchObject({ status: "ready", key: gifKey, mimeType: "image/gif", width: 20, height: 10, variants: [] });
    expect([...bucket.objects.keys()]).toEqual([gifKey]);
  });

  test("a repeated event for the deleted gif leaves the webp alone and sends no result", async () => {
    await upload(await noisyGif(3), "", "original.gif");
    results.length = 0;
    const message = { body: { object: { key: gifKey } }, ack: vi.fn(), retry: vi.fn() };

    await optimise.queue({ messages: [message] }, { MEDIA_BUCKET: bucket, RESULTS: { send: async (result: UploadResult) => void results.push(result) } });

    expect(message.ack).toHaveBeenCalled();
    expect(results).toEqual([]);
    expect(bucket.objects.has(webpKey)).toBe(true);
  });

  test("a reply that is not a webp keeps the gif", async () => {
    const gif = await noisyGif(3);
    const result = await upload(gif, "", "original.gif", { IMAGES: imagesReturning(new Uint8Array(10)) });

    expect(result).toMatchObject({ status: "ready", key: gifKey, mimeType: "image/gif" });
    expect([...bucket.objects.keys()]).toEqual([gifKey]);
  });

  test("a missing binding keeps the gif as ready", async () => {
    const result = await upload(await noisyGif(3), "", "original.gif", {});

    expect(result).toMatchObject({ status: "ready", key: gifKey, mimeType: "image/gif", variants: [] });
    expect([...bucket.objects.keys()]).toEqual([gifKey]);
  });

  test("a conversion that throws keeps the gif as ready, with no webp in the bucket", async () => {
    const result = await upload(await noisyGif(3), "", "original.gif", { IMAGES: IMAGES_THAT_THROW });

    expect(result).toMatchObject({ status: "ready", key: gifKey, mimeType: "image/gif", variants: [] });
    expect([...bucket.objects.keys()]).toEqual([gifKey]);
  });
});

describe("the bucket of the event", () => {
  const PRIVATE_NAME = "private-bucket";
  const KEY = `${FOLDER}/original.png`;

  async function run(eventBucket: string | undefined) {
    const privateBucket = createBucket();
    const sent: UploadResult[] = [];
    const env = {
      MEDIA_BUCKET: bucket,
      PRIVATE_BUCKET: privateBucket,
      PRIVATE_BUCKET_NAME: PRIVATE_NAME,
      IMAGES: createImagesFake(),
      RESULTS: { send: async (result: UploadResult) => void sent.push(result) },
    };
    const stored = { bytes: await image(800, 600), customMetadata: { uploadid: UPLOAD_ID, sizes: "thumb=400" } };
    (eventBucket === PRIVATE_NAME ? privateBucket : bucket).objects.set(KEY, stored);

    const body = { ...(eventBucket === undefined ? {} : { bucket: eventBucket }), object: { key: KEY } };
    await optimise.queue({ messages: [{ body, ack: vi.fn(), retry: vi.fn() }] }, env);

    return { privateBucket, sent };
  }

  test("an event of the private bucket reads from it and writes its variants there", async () => {
    const { privateBucket, sent } = await run(PRIVATE_NAME);

    expect(sent).toMatchObject([{ status: "ready", uploadId: UPLOAD_ID }]);
    expect(privateBucket.objects.has(`${FOLDER}/thumb.webp`)).toBe(true);
    expect(bucket.objects.size).toBe(0);
  });

  test("an event of the public bucket stays in the public bucket", async () => {
    const { privateBucket } = await run("media-bucket");

    expect(bucket.objects.has(`${FOLDER}/thumb.webp`)).toBe(true);
    expect(privateBucket.objects.size).toBe(0);
  });

  test("an event with no bucket name goes to the public bucket", async () => {
    const { privateBucket } = await run(undefined);

    expect(bucket.objects.has(`${FOLDER}/thumb.webp`)).toBe(true);
    expect(privateBucket.objects.size).toBe(0);
  });

  test("a rejected private upload deletes its folder from the private bucket only", async () => {
    const privateBucket = createBucket();
    privateBucket.objects.set(KEY, { bytes: new Uint8Array([1, 2, 3]), customMetadata: { uploadid: UPLOAD_ID } });
    bucket.objects.set(`${FOLDER}/other.png`, { bytes: new Uint8Array([9]), customMetadata: {} });
    const env = {
      MEDIA_BUCKET: bucket,
      PRIVATE_BUCKET: privateBucket,
      PRIVATE_BUCKET_NAME: PRIVATE_NAME,
      RESULTS: { send: async () => {} },
    };

    await optimise.queue(
      { messages: [{ body: { bucket: PRIVATE_NAME, object: { key: KEY } }, ack: vi.fn(), retry: vi.fn() }] },
      env
    );

    expect(privateBucket.objects.size).toBe(0);
    expect(bucket.objects.has(`${FOLDER}/other.png`)).toBe(true);
  });
});
