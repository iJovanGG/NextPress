import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

// The real signer, wrapped so the test can read the visibility it gets.
vi.mock("NextPress/media/storage", async (importOriginal) => {
  const original = await importOriginal<typeof import("NextPress/media/storage")>();
  return { ...original, presignUpload: vi.fn(original.presignUpload) };
});

const { presignFile } = await import("NextPress/uploads/presignFile");
const storage = await import("NextPress/media/storage");
const { fileUploads } = await import("NextPress/db/schema/fileUploads");

const INPUT = {
  file: { name: "C:\\fakepath\\id.pdf", type: "application/pdf", size: 1000 },
  uploadLocation: "profiles/7",
  scope: "profile:id",
  uploadType: "profile",
  validTime: 600,
};

beforeEach(truncateAll);

afterAll(closeTestDb);

test("a private file gets a private upload with its type and scope, and a ticket signed as private", async () => {
  const before = Date.now();

  const ticket = await presignFile({ ...INPUT, visibility: "private" });

  const [upload] = await testDb.select().from(fileUploads);
  expect(upload).toMatchObject({
    id: ticket.uploadId,
    scope: "profile:id",
    uploadType: "profile",
    visibility: "private",
    status: "pending",
    fileData: { name: "id.pdf" },
  });
  expect(upload.key).toMatch(/^profiles\/7\/[0-9a-f-]{36}\/original\.pdf$/);
  expect(upload.validUntil!.getTime()).toBeGreaterThanOrEqual(before + 600 * 1000);
  expect(vi.mocked(storage.presignUpload).mock.calls.at(-1)![5]).toBe("private");
});

test("a file with no visibility is public", async () => {
  await presignFile(INPUT);

  const [upload] = await testDb.select().from(fileUploads);
  expect(upload.visibility).toBe("public");
  expect(vi.mocked(storage.presignUpload).mock.calls.at(-1)![5]).toBe("public");
});

test("the variants are signed into the ticket", async () => {
  const ticket = await presignFile({ ...INPUT, sizeVariants: { medium: 640, large: 1280 } });

  expect(ticket.headers["x-amz-meta-sizes"]).toBe("medium=640,large=1280");
});

test.each([
  [{ uploadLocation: "../x" }, /unsafe upload location/],
  [{ uploadType: "Profile" }, /unsafe upload type/],
  [{ uploadType: "media" }, /"media"/],
])("a bad setup %j throws before any upload is written", async (change, message) => {
  await expect(presignFile({ ...INPUT, ...change })).rejects.toThrow(message);
  expect(await testDb.select().from(fileUploads)).toEqual([]);
});
