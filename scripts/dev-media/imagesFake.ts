import sharp from "sharp";

// The Cloudflare Images binding, over sharp. Only the calls that
// scripts/workers/optimise.ts makes: info(), input().output() and input().transform().output().
// The variant bytes differ from Cloudflare's. The sizes follow the same rules.

interface TransformOptions {
  width: number;
  height: number;
  fit: "scale-down";
}

interface OutputOptions {
  format: "image/webp";
  quality: number;
}

async function bytesOf(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  return Buffer.from(await new Response(stream).arrayBuffer());
}

function webpResult(bytes: Buffer, output: OutputOptions) {
  return {
    response: () =>
      new Response(new Uint8Array(bytes), {
        headers: { "content-type": output.format },
      }),
  };
}

export function createImagesFake() {
  return {
    async info(stream: ReadableStream<Uint8Array>) {
      const bytes = await bytesOf(stream);
      const meta = await sharp(bytes).metadata();
      return {
        format: `image/${meta.format}`,
        fileSize: bytes.byteLength,
        width: meta.width!,
        height: meta.height!,
      };
    },

    input(stream: ReadableStream<Uint8Array>) {
      return {
        // Like the binding, it keeps every frame of an animation.
        async output(output: OutputOptions) {
          const converted = await sharp(await bytesOf(stream), { animated: true })
            .webp({ quality: output.quality })
            .toBuffer();

          return webpResult(converted, output);
        },

        transform(transform: TransformOptions) {
          return {
            async output(output: OutputOptions) {
              const variant = await sharp(await bytesOf(stream))
                .resize({
                  width: transform.width,
                  height: transform.height,
                  fit: "inside",
                  withoutEnlargement: true,
                })
                .webp({ quality: output.quality })
                .toBuffer();

              return webpResult(variant, output);
            },
          };
        },
      };
    },
  };
}
