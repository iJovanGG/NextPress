import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
const storage = vi.hoisted(() => ({ presignPrivateGet: vi.fn() }));
vi.mock("NextPress/media/storage", () => storage);

const { presignPrivateDownload } = await import("NextPress/uploads/privateDownload");
const { createFileUpload } = await import("NextPress/db/queries/fileUploads");

const FILE_KEY = "2026/11/folder/original.pdf";

async function insertUpload(
  change: { status?: string; visibility?: "public" | "private"; uploadType?: string } = {}
): Promise<string> {
  const uploadId = await createFileUpload({
    key: FILE_KEY,
    scope: "forms/7:cv",
    name: "cv.pdf",
    validUntil: new Date(Date.now() + 60_000),
    uploadType: change.uploadType ?? "form",
    visibility: change.visibility ?? "private",
  });
  const fileData = { name: "My CV.pdf", mimeType: "application/pdf", size: 10, key: FILE_KEY };
  await rawTestSql`
    update file_uploads set status = ${change.status ?? "committed"}, file_data = ${JSON.stringify(fileData)}::jsonb
    where id = ${uploadId}
  `;
  return uploadId;
}

beforeEach(async () => {
  vi.clearAllMocks();
  storage.presignPrivateGet.mockResolvedValue("https://r2.test/signed");
  await truncateAll();
});

afterAll(closeTestDb);

test("a committed private upload of the type gets a URL for its file and its name", async () => {
  const uploadId = await insertUpload();

  expect(await presignPrivateDownload(uploadId, "form", 60)).toBe("https://r2.test/signed");
  expect(storage.presignPrivateGet).toHaveBeenCalledWith(FILE_KEY, "My CV.pdf", 60);
});

test.each([
  ["a type that does not match", { uploadType: "profile" }],
  ["a public upload", { visibility: "public" as const }],
  ["a ready upload", { status: "ready" }],
  ["a marked upload", { status: "to_be_deleted" }],
  ["a deleted upload", { status: "deleted" }],
])("%s gets no URL", async (_name, change) => {
  const uploadId = await insertUpload(change);

  expect(await presignPrivateDownload(uploadId, "form", 60)).toBeUndefined();
  expect(storage.presignPrivateGet).not.toHaveBeenCalled();
});

test("an unknown id and an id that is not a uuid get no URL", async () => {
  expect(await presignPrivateDownload("6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f", "form", 60)).toBeUndefined();
  expect(await presignPrivateDownload("nope", "form", 60)).toBeUndefined();
});

test.each([0, -1, 604_801, 1.5, Number.NaN])("a TTL of %s throws", async (ttl) => {
  const uploadId = await insertUpload();

  await expect(presignPrivateDownload(uploadId, "form", ttl)).rejects.toThrow(/TTL/);
});

test.each([1, 604_800])("a TTL of %s is allowed", async (ttl) => {
  const uploadId = await insertUpload();

  expect(await presignPrivateDownload(uploadId, "form", ttl)).toBe("https://r2.test/signed");
});
