import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createImagesFake } from "../../scripts/dev-media/imagesFake";

function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new Response(bytes as BodyInit).body!;
}

async function makePng(width: number, height: number): Promise<Uint8Array> {
  return sharp({
    create: { width, height, channels: 3, background: "#369" },
  })
    .png()
    .toBuffer();
}

describe("images fake", () => {
  it("reports the true size of an image", async () => {
    const images = createImagesFake();

    const info = await images.info(streamOf(await makePng(400, 200)));

    expect(info).toMatchObject({ width: 400, height: 200 });
  });

  it("makes a webp variant that fits its bound", async () => {
    const images = createImagesFake();

    const result = await images
      .input(streamOf(await makePng(400, 200)))
      .transform({ width: 100, height: 100, fit: "scale-down" })
      .output({ format: "image/webp", quality: 82 });
    const variant = new Uint8Array(await result.response().arrayBuffer());
    const meta = await sharp(variant).metadata();

    expect(meta).toMatchObject({ format: "webp", width: 100, height: 50 });
  });

  it("does not enlarge an image that is inside the bound", async () => {
    const images = createImagesFake();

    const result = await images
      .input(streamOf(await makePng(60, 40)))
      .transform({ width: 100, height: 100, fit: "scale-down" })
      .output({ format: "image/webp", quality: 82 });
    const meta = await sharp(
      new Uint8Array(await result.response().arrayBuffer())
    ).metadata();

    expect(meta).toMatchObject({ width: 60, height: 40 });
  });

  it("keeps every frame of an animated input when it has no transform step", async () => {
    const images = createImagesFake();
    const pictures = await Promise.all(
      [0, 1, 2].map((i) => sharp({ create: { width: 30, height: 20, channels: 3, background: { r: i * 90, g: 40, b: 90 } } }).png().toBuffer())
    );
    const gif = await sharp(pictures, { join: { animated: true } }).gif({ delay: [100, 100, 100], loop: 0 }).toBuffer();

    const result = await images.input(streamOf(gif)).output({ format: "image/webp", quality: 82 });
    const meta = await sharp(new Uint8Array(await result.response().arrayBuffer()), { pages: -1 }).metadata();

    expect(meta).toMatchObject({ format: "webp", width: 30, pageHeight: 20, pages: 3 });
  });
});
