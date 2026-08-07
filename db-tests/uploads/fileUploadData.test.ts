import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";

// A real PUT to the local bucket, then a verifier result posted by hand, because
// the worker does not run in the tests. Needs the nextpress-minio container.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { commitUploadedFiles, createFileUpload } = await import("NextPress/db/queries/fileUploads");
const { deleteUploadFolder, presignUpload } = await import("NextPress/media/storage");
const { buildObjectPrefix, canonicalKeyFor, prefixOf } = await import("NextPress/media/uploadPolicy");
const { POST: postResult } = await import("../../app/api/media/result/route");
const { fileUploads } = await import("NextPress/db/schema/fileUploads");

const SCOPE = "jobs:cv";
const SIZES = "medium=640";

const PDF = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");
// The 8-byte PNG signature; the verifier is faked, so the bytes need not decode.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const folders: string[] = [];

async function uploadFile(name: string, mimeType: string, bytes: Uint8Array<ArrayBuffer>):Promise<{ uploadId: string; key: string }> {
  const key = canonicalKeyFor(buildObjectPrefix(), mimeType);
  folders.push(prefixOf(key));
  const uploadId = await createFileUpload({ key, scope: SCOPE, name, validUntil: new Date(Date.now() + 600_000), uploadType: "form" });

  const url = await presignUpload(key, mimeType, bytes.byteLength, uploadId, SIZES, "public");
  const put = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": mimeType,
      "If-None-Match": "*",
      "x-amz-meta-uploadid": uploadId,
      "x-amz-meta-sizes": SIZES,
    },
    body: bytes,
  });
  expect(put.status).toBe(200);

  return { uploadId, key };
}

function sendResult(body: unknown): Promise<Response> {
  return postResult(
    new Request("http://test.local/api/media/result", {
      method: "POST",
      headers: { "x-nextpress-upload-secret": "secret" },
      body: JSON.stringify(body),
    })
  );
}

function pdfResult(uploadId: string, key: string) {
  return { uploadId, status: "ready", key, mimeType: "application/pdf", size: PDF.byteLength, variants: [] };
}

async function fileDataOf(uploadId: string) {
  const [found] = await testDb.select().from(fileUploads).where(eq(fileUploads.id, uploadId));
  return found.fileData;
}

beforeEach(async () => {
  process.env.NEXTPRESS_MEDIA_SECRET = "secret";
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await truncateAll();
});

afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => deleteUploadFolder(folder, "public")));
});

afterAll(closeTestDb);

test("a pdf sent to a presigned url commits with its name, type, size and key", async () => {
  const { uploadId, key } = await uploadFile("cv.pdf", "application/pdf", PDF);
  await sendResult(pdfResult(uploadId, key));

  const commit = await commitUploadedFiles([uploadId], SCOPE, testDb);

  const expected = { name: "cv.pdf", mimeType: "application/pdf", size: PDF.byteLength, key };
  expect(commit.files).toEqual([{ id: uploadId, fileData: expected, visibility: "public" }]);
  expect(await fileDataOf(uploadId)).toEqual(expected);
});

test("an image sent to a presigned url commits with its dimensions and variants", async () => {
  const { uploadId, key } = await uploadFile("photo.png", "image/png", PNG);
  const medium = `${prefixOf(key)}/medium.webp`;
  await sendResult({
    uploadId,
    status: "ready",
    key,
    mimeType: "image/png",
    size: PNG.byteLength,
    width: 1200,
    height: 800,
    variants: [{ label: "medium", key: medium, mimeType: "image/webp", size: 4, width: 640, height: 427 }],
  });

  const commit = await commitUploadedFiles([uploadId], SCOPE, testDb);

  expect(commit.files[0].fileData).toEqual({
    name: "photo.png",
    mimeType: "image/png",
    size: PNG.byteLength,
    key,
    width: 1200,
    height: 800,
    variants: { medium: { key: medium, mimeType: "image/webp", size: 4, width: 640, height: 427 } },
  });
});

test("the name takes the extension of the verified type", async () => {
  const { uploadId, key } = await uploadFile("cv.txt.pdf", "application/pdf", PDF);
  await sendResult({ ...pdfResult(uploadId, key), mimeType: "image/png" });

  expect(await fileDataOf(uploadId)).toMatchObject({ name: "cv.txt.png" });
});

test("a repeated ready result does not change the file data", async () => {
  const { uploadId, key } = await uploadFile("cv.pdf", "application/pdf", PDF);
  await sendResult(pdfResult(uploadId, key));

  await sendResult({ ...pdfResult(uploadId, key), size: 1 });

  expect(await fileDataOf(uploadId)).toMatchObject({ size: PDF.byteLength });
});

test("a failed result keeps only the name", async () => {
  const { uploadId } = await uploadFile("cv.pdf", "application/pdf", PDF);

  await sendResult({ uploadId, status: "failed", reason: "not a pdf" });

  expect(await fileDataOf(uploadId)).toEqual({ name: "cv.pdf" });
});
