import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { createMediaUpload } = await import("NextPress/db/queries/fileUploads");
const { fileUploads } = await import("NextPress/db/schema/fileUploads");
const { media } = await import("NextPress/db/schema/media");

const AUTHOR = "upload-author";

const INPUT = {
  key: "2026/11/abc/original.jpg",
  filename: "cat.jpg",
  mimeType: "image/jpeg",
  size: 1000,
  userId: AUTHOR,
};

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("an upload request stores a pending upload with the media id and the expected key", async () => {
  const { mediaId, uploadId } = await createMediaUpload(INPUT);

  const [upload] = await testDb.select().from(fileUploads).where(eq(fileUploads.id, uploadId));

  expect(upload).toMatchObject({ mediaId, key: INPUT.key, status: "pending" });
});

test("two requests get two different upload ids", async () => {
  const first = await createMediaUpload(INPUT);
  const second = await createMediaUpload({ ...INPUT, key: "2026/11/def/original.jpg" });

  expect(first.uploadId).not.toBe(second.uploadId);
});

test("a failed upload insert leaves no media record", async () => {
  await createMediaUpload(INPUT);

  // The same key breaks the unique key of the media table.
  await expect(createMediaUpload(INPUT)).rejects.toThrow();

  expect(await testDb.select().from(media)).toHaveLength(1);
  expect(await testDb.select().from(fileUploads)).toHaveLength(1);
});

test("deleting the media record deletes its upload", async () => {
  const { mediaId, uploadId } = await createMediaUpload(INPUT);

  await testDb.delete(media).where(eq(media.id, mediaId));

  const left = await testDb.select().from(fileUploads).where(eq(fileUploads.id, uploadId));
  expect(left).toHaveLength(0);
});
