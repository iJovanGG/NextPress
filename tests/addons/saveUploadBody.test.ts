import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { saveUploadBody } from "NextPress/addons/saveUploadBody";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "np-body-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function bodyOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

test("a body within the limit is written whole", async () => {
  const file = path.join(dir, "ok.zip");

  expect(await saveUploadBody(bodyOf([new Uint8Array(6), new Uint8Array(4)]), file, 10)).toBe(true);
  expect(readFileSync(file)).toHaveLength(10);
});

test("a body over the limit stops and reports it", async () => {
  const file = path.join(dir, "big.zip");

  expect(await saveUploadBody(bodyOf([new Uint8Array(6), new Uint8Array(6)]), file, 10)).toBe(false);
});
