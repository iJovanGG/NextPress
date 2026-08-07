import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, testDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { commitUploadedFiles, createFileUpload, expireFileUpload, lockFileUploadsForUpdate } = await import(
  "NextPress/db/queries/fileUploads"
);
const { validateFileUploads } = await import("NextPress/uploads/validateFileUploads");
const { fileUploads } = await import("NextPress/db/schema/fileUploads");

const SCOPE = "forms:7:cv";
const CONFIG = { fileTypes: ["application/pdf"], maxFileSize: 1024 * 1024, multiple: false };

async function insertReadyUpload(): Promise<string> {
  const key = `forms/7/${crypto.randomUUID()}/original.pdf`;
  const uploadId = await createFileUpload({ key, scope: SCOPE, name: "cv.pdf", validUntil: new Date(Date.now() + 600_000), uploadType: "form" });
  const fileData = { name: "cv.pdf", mimeType: "application/pdf", size: 2000, key };
  await testDb.update(fileUploads).set({ status: "ready", fileData }).where(eq(fileUploads.id, uploadId));

  return uploadId;
}

async function statusOf(uploadId: string): Promise<string> {
  const [found] = await testDb.select().from(fileUploads).where(eq(fileUploads.id, uploadId));
  return found.status;
}

beforeEach(truncateAll);

afterAll(closeTestDb);

test("lock, check and commit in one transaction commit the uploads of the field", async () => {
  const uploadId = await insertReadyUpload();

  const commit = await testDb.transaction(async (tx) => {
    const uploads = await lockFileUploadsForUpdate([uploadId], tx);
    expect(validateFileUploads(CONFIG, [uploadId], uploads, SCOPE)).toBeUndefined();
    return commitUploadedFiles([uploadId], SCOPE, tx);
  });

  expect(commit.failedIds).toEqual([]);
  expect(await statusOf(uploadId)).toBe("committed");
});

test("the lock returns the upload with its scope, status, deadline and file data, and leaves out an unknown id and an id that is not a uuid", async () => {
  const uploadId = await insertReadyUpload();
  const unknown = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

  const uploads = await testDb.transaction((tx) => lockFileUploadsForUpdate([uploadId, unknown, "not-a-uuid"], tx));

  expect(uploads).toEqual([
    expect.objectContaining({
      id: uploadId,
      scope: SCOPE,
      status: "ready",
      validUntil: expect.any(Date),
      fileData: expect.objectContaining({ mimeType: "application/pdf", size: 2000 }),
    }),
  ]);
});

test("a sweep expire waits for the lock and then expires nothing", async () => {
  const uploadId = await insertReadyUpload();
  let expire: Promise<boolean> | undefined;
  let expireSettled = false;

  await testDb.transaction(async (tx) => {
    await lockFileUploadsForUpdate([uploadId], tx);

    // A negative grace stands for a clock past the deadline, so the sweep's condition matches.
    expire = expireFileUpload(uploadId, -1200).finally(() => {
      expireSettled = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(expireSettled).toBe(false);

    await commitUploadedFiles([uploadId], SCOPE, tx);
  });

  expect(await expire).toBe(false);
  expect(await statusOf(uploadId)).toBe("committed");
});

test("without the lock the same sweep expire fails the upload", async () => {
  const uploadId = await insertReadyUpload();

  expect(await expireFileUpload(uploadId, -1200)).toBe(true);
  expect(await rawTestSql`select status from file_uploads where id = ${uploadId}`).toEqual([{ status: "failed" }]);
});
