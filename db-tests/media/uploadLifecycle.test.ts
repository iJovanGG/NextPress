import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

// One upload from the request to the stream, against the real database. Only the
// bucket and the guards are replaced.
const guards = vi.hoisted(() => ({
  canCurrentUserUploadMedia: vi.fn(),
  canCurrentUserListMedia: vi.fn(),
  canCurrentUserManageMedia: vi.fn(),
  isMediaListed: vi.fn(),
}));

const storage = vi.hoisted(() => ({
  presignUpload: vi.fn(),
  deleteUploadFolder: vi.fn(),
  UPLOAD_ID_METADATA: "uploadid",
  SIZES_METADATA: "sizes",
}));

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("NextPress/media/config", () => ({
  publicUrl: (key: string) => `https://cdn.test/${key}`,
}));
vi.mock("NextPress/media/storage", () => storage);
vi.mock("NextPress/guards/mediaGuards", () => guards);

const { requestUpload } = await import("NextPress/media/actions");
const { POST: postResult } = await import("../../app/api/media/result/route");
const { GET: getEvents } = await import("../../app/api/media/events/route");
const { clearUploadConfirmations, waitForUploadConfirmation } = await import("NextPress/uploads/uploadConfirmationCache");
const { sweepStrandedUploads } = await import("NextPress/uploads/uploadSweep");
const { fileUploads } = await import("NextPress/db/schema/fileUploads");
const { media } = await import("NextPress/db/schema/media");
const { outboxEvents } = await import("NextPress/db/schema/outboxEvents");

const AUTHOR = "upload-author";

const REQUEST = { filename: "cat.jpg", contentType: "image/jpeg", size: 1000 };

async function startUpload() {
  const response = await requestUpload(REQUEST);
  if (!response.ok) throw new Error("expected a ticket");

  const [upload] = await testDb
    .select()
    .from(fileUploads)
    .where(eq(fileUploads.id, response.ticket.uploadId));

  return { ticket: response.ticket, upload };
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

function readyResult(uploadId: string, key: string) {
  return { uploadId, status: "ready", key, mimeType: "image/jpeg", size: 900, width: 40, height: 30, variants: [] };
}

async function readStream(response: Response): Promise<string> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let out = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }

  return out;
}

function watch(uploadIds: string): Promise<Response> {
  return getEvents(new Request(`http://test.local/api/media/events?ids=${uploadIds}`));
}

async function mediaOf(mediaId: number | null) {
  const [found] = await testDb.select().from(media).where(eq(media.id, mediaId ?? 0));
  return found;
}

async function uploadOf(uploadId: string) {
  const [found] = await testDb.select().from(fileUploads).where(eq(fileUploads.id, uploadId));
  return found;
}

beforeEach(async () => {
  process.env.NEXTPRESS_MEDIA_SECRET = "secret";
  // The confirmation event is written only when more than one instance runs.
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.clearAllMocks();
  clearUploadConfirmations();
  await truncateAll();
  await seedUser(AUTHOR);

  guards.canCurrentUserUploadMedia.mockResolvedValue({ authorId: AUTHOR });
  guards.canCurrentUserListMedia.mockResolvedValue({ visibility: {} });
  guards.canCurrentUserManageMedia.mockResolvedValue(true);
  storage.presignUpload.mockResolvedValue("https://r2.test/signed");
  storage.deleteUploadFolder.mockResolvedValue(undefined);
});

afterAll(closeTestDb);

test("a ticket carries the upload id, and the upload is stored as pending", async () => {
  const { ticket, upload } = await startUpload();

  expect(ticket.uploadId).toMatch(/^[0-9a-f-]{36}$/);
  expect(ticket.headers["x-amz-meta-uploadid"]).toBe(ticket.uploadId);
  expect(upload).toMatchObject({
    status: "pending",
    mediaId: expect.any(Number),
    uploadType: "media",
    visibility: "public",
  });
  expect(storage.presignUpload.mock.calls[0][3]).toBe(ticket.uploadId);
});

test("a ready result completes the upload and the media record, and the stream sends the item", async () => {
  const { ticket, upload } = await startUpload();

  const response = await sendResult(readyResult(ticket.uploadId, upload.key));
  expect(response.status).toBe(200);

  expect(await uploadOf(ticket.uploadId)).toMatchObject({ status: "ready", fileData: null, scope: null });
  expect(await mediaOf(upload.mediaId)).toMatchObject({ status: "ready", size: 900, width: 40 });

  const body = await readStream(await watch(ticket.uploadId));
  expect(body).toContain("event: ready");
  expect(body).toContain(`"uploadId":"${ticket.uploadId}"`);
  expect(body).toContain('"filename":"cat.jpg"');
});

test("a failed result fails the upload and the media record, and the stream sends the reason", async () => {
  const { ticket, upload } = await startUpload();

  await sendResult({ uploadId: ticket.uploadId, status: "failed", reason: "Not an image." });

  expect((await uploadOf(ticket.uploadId)).status).toBe("failed");
  expect((await mediaOf(upload.mediaId)).status).toBe("failed");

  const body = await readStream(await watch(ticket.uploadId));
  expect(body).toContain("event: failed");
  expect(body).toContain("Not an image.");
});

test("a verdict writes one upload_confirmation event", async () => {
  const { ticket, upload } = await startUpload();

  await sendResult(readyResult(ticket.uploadId, upload.key));

  const events = await testDb.select().from(outboxEvents).where(eq(outboxEvents.channel, "upload_confirmation"));
  expect(events).toHaveLength(1);
  expect(events[0].payload).toEqual({ uploadId: ticket.uploadId, outcome: { status: "ready" } });
});

test("a repeated result changes nothing", async () => {
  const { ticket, upload } = await startUpload();
  await sendResult(readyResult(ticket.uploadId, upload.key));

  const repeat = await sendResult({ ...readyResult(ticket.uploadId, upload.key), size: 5 });

  expect(await repeat.json()).toEqual({ ok: true, applied: false });
  expect((await mediaOf(upload.mediaId)).size).toBe(900);
});

test("a failure that arrives after a ready result cannot undo it", async () => {
  const { ticket, upload } = await startUpload();
  await sendResult(readyResult(ticket.uploadId, upload.key));

  await sendResult({ uploadId: ticket.uploadId, status: "failed", reason: "late" });

  expect((await uploadOf(ticket.uploadId)).status).toBe("ready");
  expect((await mediaOf(upload.mediaId)).status).toBe("ready");

  const events = await testDb.select().from(outboxEvents).where(eq(outboxEvents.channel, "upload_confirmation"));
  expect(events).toHaveLength(1);
});

test("a result with a key outside the upload folder is rejected, and both records stay pending", async () => {
  const { ticket } = await startUpload();

  const response = await sendResult(readyResult(ticket.uploadId, "2026/01/other/original.jpg"));

  expect(response.status).toBe(422);
  expect((await uploadOf(ticket.uploadId)).status).toBe("pending");
});

test("a result for an unknown upload id is refused", async () => {
  const response = await sendResult(readyResult("6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f", "2026/01/x/original.jpg"));

  expect(response.status).toBe(404);
});

test("a result with a media id in place of an upload id is refused", async () => {
  const response = await sendResult({ mediaId: 1, status: "failed" });

  expect(response.status).toBe(404);
});

test("a result without the secret is refused", async () => {
  const { ticket } = await startUpload();

  const response = await postResult(
    new Request("http://test.local/api/media/result", {
      method: "POST",
      body: JSON.stringify({ uploadId: ticket.uploadId, status: "failed" }),
    })
  );

  expect(response.status).toBe(404);
  expect((await uploadOf(ticket.uploadId)).status).toBe("pending");
});

test("the stream does not watch an upload whose media record the user cannot manage", async () => {
  const { ticket, upload } = await startUpload();
  await sendResult(readyResult(ticket.uploadId, upload.key));
  guards.canCurrentUserManageMedia.mockResolvedValue(false);

  const response = await watch(ticket.uploadId);

  expect(response.status).toBe(404);
});

test.each([["no ids", ""], ["a media id", "7"], ["text", "abc"]])("the stream refuses %s", async (_label, ids) => {
  const response = await watch(ids);

  expect(response.status).toBe(404);
});

test("a signed-out caller gets the opaque 404 from the stream", async () => {
  const { ticket } = await startUpload();
  guards.canCurrentUserListMedia.mockResolvedValue(undefined);

  expect((await watch(ticket.uploadId)).status).toBe(404);
});

// Old enough for the sweep: past the presign and the verification grace.
async function ageUpload(uploadId: string): Promise<void> {
  await testDb
    .update(fileUploads)
    .set({ createdAt: new Date(Date.now() - 60 * 60 * 1000) })
    .where(eq(fileUploads.id, uploadId));
}

test("the sweep deletes the folder, fails both records, writes the event and settles a waiter", async () => {
  const { ticket, upload } = await startUpload();
  await ageUpload(ticket.uploadId);
  const waiting = waitForUploadConfirmation(ticket.uploadId);

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).toHaveBeenCalledWith(upload.key.split("/").slice(0, -1).join("/"), "public");
  expect((await uploadOf(ticket.uploadId)).status).toBe("failed");
  expect((await mediaOf(upload.mediaId)).status).toBe("failed");
  await expect(waiting).resolves.toEqual({ status: "failed", reason: "The upload was not verified in time." });

  const events = await testDb.select().from(outboxEvents).where(eq(outboxEvents.channel, "upload_confirmation"));
  expect(events).toHaveLength(1);
  expect(events[0].payload).toEqual({
    uploadId: ticket.uploadId,
    outcome: { status: "failed", reason: "The upload was not verified in time." },
  });
});

test("the sweep leaves an upload that is younger than the cutoff", async () => {
  const { ticket } = await startUpload();

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).not.toHaveBeenCalled();
  expect((await uploadOf(ticket.uploadId)).status).toBe("pending");
});

test("the sweep leaves an upload that a verdict already settled", async () => {
  const { ticket, upload } = await startUpload();
  await sendResult(readyResult(ticket.uploadId, upload.key));
  await ageUpload(ticket.uploadId);

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).not.toHaveBeenCalled();
  expect((await mediaOf(upload.mediaId)).status).toBe("ready");
});

test("a storage error on one upload leaves it pending, and the pass goes on", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const first = await startUpload();
  const second = await startUpload();
  await ageUpload(first.ticket.uploadId);
  await ageUpload(second.ticket.uploadId);
  storage.deleteUploadFolder.mockRejectedValueOnce(new Error("bucket unreachable"));

  await sweepStrandedUploads();

  const statuses = [(await uploadOf(first.ticket.uploadId)).status, (await uploadOf(second.ticket.uploadId)).status];
  expect(statuses.sort()).toEqual(["failed", "pending"]);
});

test("the sweep fails an upload that has no media record", async () => {
  const [bare] = await testDb
    .insert(fileUploads)
    .values({
      key: "2026/01/bare/original.pdf",
      uploadType: "form",
      createdAt: new Date(Date.now() - 60 * 60 * 1000),
      validUntil: new Date(Date.now() + 60 * 60 * 1000),
    })
    .returning({ id: fileUploads.id });

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).toHaveBeenCalledWith("2026/01/bare", "public");
  expect((await uploadOf(bare.id)).status).toBe("failed");
});
