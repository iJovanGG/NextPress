import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

// Writes a request body to a file and stops at maxBytes, so an upload never
// holds more than the limit on disk or in memory. Returns false when the body is
// larger; the caller deletes the partial file.
export async function saveUploadBody(
  body: ReadableStream<Uint8Array>,
  filePath: string,
  maxBytes: number
): Promise<boolean> {
  let received = 0;
  let tooLarge = false;

  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      if (received > maxBytes) {
        tooLarge = true;
        callback(new Error("too large"));
        return;
      }
      callback(null, chunk);
    },
  });

  try {
    await pipeline(Readable.fromWeb(body as never), counter, createWriteStream(filePath));
  } catch (error) {
    if (tooLarge) return false;
    throw error;
  }
  return true;
}
