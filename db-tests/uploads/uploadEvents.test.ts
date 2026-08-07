import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createFileUpload } = await import("NextPress/db/queries/fileUploads");
const { POST: postResult } = await import("../../app/api/media/result/route");
const { GET: getEvents } = await import("../../app/api/upload-events/route");
const { clearUploadConfirmations } = await import("NextPress/uploads/uploadConfirmationCache");

const KEY_PREFIX = "forms/7/0b9a3a52-8f3e-4a8e-9a57-1c2d3e4f5a6b";

async function pendingUpload(): Promise<string> {
  const validUntil = new Date(Date.now() + 60_000);
  return createFileUpload({ key: `${KEY_PREFIX}/original.pdf`, scope: "forms/7:cv", name: "cv.pdf", validUntil, uploadType: "form" });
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

function readyResult(uploadId: string) {
  return { uploadId, status: "ready", key: `${KEY_PREFIX}/original.pdf`, mimeType: "application/pdf", size: 900 };
}

async function readStream(response: Response): Promise<string> {
  return new Response(response.body).text();
}

function watch(ids: string): Promise<Response> {
  return getEvents(new Request(`http://test.local/api/upload-events?ids=${ids}`));
}

beforeEach(async () => {
  process.env.NEXTPRESS_MEDIA_SECRET = "secret";
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  clearUploadConfirmations();
  await truncateAll();
});

afterAll(closeTestDb);

test("a ready verdict sends the upload id only, with no login", async () => {
  const uploadId = await pendingUpload();
  await sendResult(readyResult(uploadId));

  const response = await watch(uploadId);

  expect(response.headers.get("content-type")).toBe("text/event-stream");
  expect(await readStream(response)).toBe(`event: ready\ndata: {"uploadId":"${uploadId}"}\n\n`);
});

test("a verdict that comes after the stream opens still reaches it", async () => {
  const uploadId = await pendingUpload();

  const response = await watch(uploadId);
  await sendResult({ uploadId, status: "failed", reason: "Not a PDF." });

  expect(await readStream(response)).toBe(`event: failed\ndata: {"uploadId":"${uploadId}","reason":"Not a PDF."}\n\n`);
});

test("an upload that is already ready in the database is sent without a wait", async () => {
  const uploadId = await pendingUpload();
  await sendResult(readyResult(uploadId));
  clearUploadConfirmations();

  expect(await readStream(await watch(uploadId))).toBe(`event: ready\ndata: {"uploadId":"${uploadId}"}\n\n`);
});

test("an upload that already failed in the database is sent without a wait", async () => {
  const uploadId = await pendingUpload();
  await sendResult({ uploadId, status: "failed", reason: "Not a PDF." });
  clearUploadConfirmations();

  const expected = `event: failed\ndata: {"uploadId":"${uploadId}","reason":"The upload could not be verified."}\n\n`;
  expect(await readStream(await watch(uploadId))).toBe(expected);
});

test("ids that are not uuids or not known get no event", async () => {
  const uploadId = await pendingUpload();
  await sendResult(readyResult(uploadId));

  const unknown = "11111111-2222-4333-8444-555555555555";
  const response = await watch(`nope,${unknown},${uploadId}`);

  expect(await readStream(response)).toBe(`event: ready\ndata: {"uploadId":"${uploadId}"}\n\n`);
});

test("a request with no known upload is refused", async () => {
  expect((await watch("nope")).status).toBe(404);
  expect((await watch("11111111-2222-4333-8444-555555555555")).status).toBe(404);
});

test("only the first 50 ids are watched", async () => {
  const fillers = Array.from({ length: 50 }, (_, index) => `11111111-2222-4333-8444-${String(index).padStart(12, "0")}`);
  const uploadId = await pendingUpload();
  await sendResult(readyResult(uploadId));

  expect((await watch([...fillers, uploadId].join(","))).status).toBe(404);
});
