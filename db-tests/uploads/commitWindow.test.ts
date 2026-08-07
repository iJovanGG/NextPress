import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, seedUser, testDb, truncateAll } from "../client";

// The setup inserts upload records directly, with a deadline. Only the bucket is replaced.
const storage = vi.hoisted(() => ({
  deleteUploadFolder: vi.fn(),
}));

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("NextPress/media/storage", () => storage);

const { commitUploadedFiles, createFileUpload, createMediaUpload } = await import("NextPress/db/queries/fileUploads");
const { sweepStrandedUploads } = await import("NextPress/uploads/uploadSweep");
const { fileUploads } = await import("NextPress/db/schema/fileUploads");
const { outboxEvents } = await import("NextPress/db/schema/outboxEvents");

import type { FileUploadStatus as Status } from "NextPress/db/schema/fileUploads";

const AUTHOR = "upload-author";
const SCOPE = "jobs:cv";

// A positive offset puts the deadline in the future, a negative one in the past.
async function insertFormUpload(
  status: Status,
  deadlineSeconds: number,
  scope = SCOPE,
  visibility: "public" | "private" = "public"
): Promise<string> {
  const folder = crypto.randomUUID();
  const uploadId = await createFileUpload({
    key: `2026/11/${folder}/original.pdf`,
    scope,
    name: "cv.pdf",
    validUntil: new Date(Date.now() + 60_000),
    uploadType: "form",
    visibility,
  });
  await rawTestSql`
    update file_uploads
    set status = ${status}, valid_until = now() + ${deadlineSeconds} * interval '1 second'
    where id = ${uploadId}
  `;

  return uploadId;
}

async function statusOf(uploadId: string): Promise<string> {
  const [found] = await testDb.select().from(fileUploads).where(eq(fileUploads.id, uploadId));
  return found.status;
}

beforeEach(async () => {
  vi.clearAllMocks();
  storage.deleteUploadFolder.mockResolvedValue(undefined);
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("ready uploads before their deadline are committed, and none is returned", async () => {
  const first = await insertFormUpload("ready", 600);
  const second = await insertFormUpload("ready", 600);

  const commit = await commitUploadedFiles([first, second], SCOPE, testDb);

  expect(commit.failedIds).toEqual([]);
  expect(await statusOf(first)).toBe("committed");
  expect(await statusOf(second)).toBe("committed");
});

test.each<[string, Status, number]>([
  ["a pending upload", "pending", 600],
  ["a failed upload", "failed", 600],
  ["a committed upload", "committed", 600],
  ["an expired upload", "ready", -60],
])("%s is returned and does not change", async (_name, status, deadline) => {
  const uploadId = await insertFormUpload(status, deadline);

  const commit = await commitUploadedFiles([uploadId], SCOPE, testDb);

  expect(commit).toEqual({ files: [], failedIds: [uploadId] });
  expect(await statusOf(uploadId)).toBe(status);
});

test("an unknown id is returned", async () => {
  const unknown = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

  expect(await commitUploadedFiles([unknown], SCOPE, testDb)).toEqual({ files: [], failedIds: [unknown] });
});

test("a media upload cannot be committed", async () => {
  const { uploadId } = await createMediaUpload({
    key: "2026/11/abc/original.jpg",
    filename: "cat.jpg",
    mimeType: "image/jpeg",
    size: 1000,
    userId: AUTHOR,
  });
  await rawTestSql`update file_uploads set status = 'ready' where id = ${uploadId}`;

  const commit = await commitUploadedFiles([uploadId], SCOPE, testDb);

  expect(commit).toEqual({ files: [], failedIds: [uploadId] });
  expect(await statusOf(uploadId)).toBe("ready");
});

test("a repeated id commits once and is not returned", async () => {
  const uploadId = await insertFormUpload("ready", 600);

  const commit = await commitUploadedFiles([uploadId, uploadId], SCOPE, testDb);

  expect(commit.files).toHaveLength(1);
  expect(commit.failedIds).toEqual([]);
  expect(await statusOf(uploadId)).toBe("committed");
});

test("an empty list commits nothing and returns no files and no failed ids", async () => {
  expect(await commitUploadedFiles([], SCOPE, testDb)).toEqual({ files: [], failedIds: [] });
});

test("a committed upload returns its file data", async () => {
  const uploadId = await insertFormUpload("ready", 600);

  const commit = await commitUploadedFiles([uploadId], SCOPE, testDb);

  expect(commit.files).toEqual([{ id: uploadId, fileData: { name: "cv.pdf" }, visibility: "public" }]);
});

test("an upload of another scope is returned and does not change", async () => {
  const uploadId = await insertFormUpload("ready", 600, "jobs:photo");

  const commit = await commitUploadedFiles([uploadId], SCOPE, testDb);

  expect(commit).toEqual({ files: [], failedIds: [uploadId] });
  expect(await statusOf(uploadId)).toBe("ready");
});

test("a rolled back transaction leaves no upload committed", async () => {
  const uploadId = await insertFormUpload("ready", 600);

  await testDb
    .transaction(async (tx) => {
      await commitUploadedFiles([uploadId], SCOPE, tx);
      throw new Error("the form entry could not be saved");
    })
    .catch(() => undefined);

  expect(await statusOf(uploadId)).toBe("ready");
});

test("the database refuses an upload with no media record and no deadline", async () => {
  const insert = rawTestSql`insert into file_uploads (key, status, upload_type) values ('2026/11/x/original.pdf', 'ready', 'form')`;

  await expect(insert).rejects.toThrow(/file_uploads_owner_or_deadline/);
});

test("the sweep deletes the folder of an expired ready upload and fails it, with no outbox event", async () => {
  const uploadId = await insertFormUpload("ready", -600);

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).toHaveBeenCalledTimes(1);
  expect(storage.deleteUploadFolder).toHaveBeenCalledWith(expect.stringMatching(/^2026\/11\/[0-9a-f-]{36}$/), "public");
  expect(await statusOf(uploadId)).toBe("failed");
  expect(await testDb.select().from(outboxEvents)).toHaveLength(0);
});

test("the sweep leaves an upload whose deadline passed within the grace", async () => {
  const uploadId = await insertFormUpload("ready", -10);

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).not.toHaveBeenCalled();
  expect(await statusOf(uploadId)).toBe("ready");
});

test("the sweep does not touch a committed upload, an upload before its deadline or a media upload", async () => {
  const committed = await insertFormUpload("committed", -600);
  const waiting = await insertFormUpload("ready", 600);
  const { uploadId: mediaUpload } = await createMediaUpload({
    key: "2026/11/abc/original.jpg",
    filename: "cat.jpg",
    mimeType: "image/jpeg",
    size: 1000,
    userId: AUTHOR,
  });
  await rawTestSql`update file_uploads set status = 'ready' where id = ${mediaUpload}`;

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).not.toHaveBeenCalled();
  expect(await statusOf(committed)).toBe("committed");
  expect(await statusOf(waiting)).toBe("ready");
  expect(await statusOf(mediaUpload)).toBe("ready");
});

test("a delete error on one expired upload leaves it ready and the pass continues", async () => {
  const broken = await insertFormUpload("ready", -900);
  const fine = await insertFormUpload("ready", -600);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  storage.deleteUploadFolder.mockRejectedValueOnce(new Error("bucket unreachable"));

  await sweepStrandedUploads();

  expect(await statusOf(broken)).toBe("ready");
  expect(await statusOf(fine)).toBe("failed");
});

// The tests set the mark directly. The delete paths set it through the trigger.
async function insertMarkedUpload(ageSeconds = 0): Promise<string> {
  const uploadId = await insertFormUpload("to_be_deleted", 600);
  await rawTestSql`update file_uploads set created_at = now() - ${ageSeconds} * interval '1 second' where id = ${uploadId}`;
  return uploadId;
}

test("the sweep deletes the folder of a marked upload and keeps the row as deleted, with no outbox event", async () => {
  const uploadId = await insertMarkedUpload();
  const [{ key }] = await rawTestSql`select key from file_uploads where id = ${uploadId}`;

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).toHaveBeenCalledTimes(1);
  expect(storage.deleteUploadFolder).toHaveBeenCalledWith(key.slice(0, key.lastIndexOf("/")), "public");
  expect(await statusOf(uploadId)).toBe("deleted");
  expect(await testDb.select().from(outboxEvents)).toHaveLength(0);
});

test("a delete error on one marked upload leaves it marked and the pass continues", async () => {
  const broken = await insertMarkedUpload(20);
  const fine = await insertMarkedUpload(10);
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  storage.deleteUploadFolder.mockRejectedValueOnce(new Error("bucket unreachable"));

  await sweepStrandedUploads();

  expect(await statusOf(broken)).toBe("to_be_deleted");
  expect(await statusOf(fine)).toBe("deleted");
  expect(error).toHaveBeenCalledWith(expect.stringContaining(broken), expect.any(Error));
  expect(log).not.toHaveBeenCalledWith(expect.stringContaining("stranded"));
});

test("one pass removes 100 marked uploads, oldest first, with no age limit", async () => {
  const newest = await insertMarkedUpload(0);
  for (let age = 1; age <= 100; age++) await insertMarkedUpload(age);

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).toHaveBeenCalledTimes(100);
  expect(await statusOf(newest)).toBe("to_be_deleted");
  const [{ count }] = await rawTestSql`select count(*)::int as count from file_uploads where status = 'deleted'`;
  expect(count).toBe(100);
});

test("removing a marked upload writes no stranded log line", async () => {
  await insertMarkedUpload();
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

  await sweepStrandedUploads();

  expect(log).not.toHaveBeenCalledWith(expect.stringContaining("stranded"));
});

test("one pass still fails only 25 expired uploads", async () => {
  for (let count = 0; count < 26; count++) await insertFormUpload("ready", -600);
  vi.spyOn(console, "log").mockImplementation(() => undefined);

  await sweepStrandedUploads();

  const [{ count }] = await rawTestSql`select count(*)::int as count from file_uploads where status = 'failed'`;
  expect(count).toBe(25);
});

test("the sweep deletes the folder of an expired private upload from the private bucket", async () => {
  await insertFormUpload("ready", -600, SCOPE, "private");

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).toHaveBeenCalledWith(expect.any(String), "private");
});

test("the sweep deletes the folder of a stranded private upload from the private bucket", async () => {
  const uploadId = await insertFormUpload("pending", 600, SCOPE, "private");
  await rawTestSql`update file_uploads set created_at = now() - interval '1 hour' where id = ${uploadId}`;

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).toHaveBeenCalledWith(expect.any(String), "private");
});

test("the sweep deletes the folder of a marked private upload from the private bucket", async () => {
  const uploadId = await insertFormUpload("to_be_deleted", 600, SCOPE, "private");

  await sweepStrandedUploads();

  expect(storage.deleteUploadFolder).toHaveBeenCalledWith(expect.any(String), "private");
  expect(await statusOf(uploadId)).toBe("deleted");
});

test("a committed private upload returns its visibility", async () => {
  const uploadId = await insertFormUpload("ready", 600, SCOPE, "private");

  const commit = await commitUploadedFiles([uploadId], SCOPE, testDb);

  expect(commit.files).toMatchObject([{ id: uploadId, visibility: "private" }]);
});
