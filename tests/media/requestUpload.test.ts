import { beforeEach, expect, test, vi } from "vitest";

const guards = vi.hoisted(() => ({
  canCurrentUserListMedia: vi.fn(),
  canCurrentUserUploadMedia: vi.fn(),
  isMediaListed: vi.fn(),
}));

const uploads = vi.hoisted(() => ({
  createMediaUpload: vi.fn(),
}));

const queries = vi.hoisted(() => ({
  findMediaById: vi.fn(),
  findMediaByIds: vi.fn(),
  listMediaPaged: vi.fn(),
}));

const storage = vi.hoisted(() => ({
  presignUpload: vi.fn(),
  UPLOAD_ID_METADATA: "uploadid",
  SIZES_METADATA: "sizes",
}));

vi.mock("NextPress/guards/mediaGuards", () => guards);
vi.mock("NextPress/db/queries/media", () => queries);
vi.mock("NextPress/db/queries/fileUploads", () => uploads);
vi.mock("NextPress/media/storage", () => storage);

const { requestUpload } = await import("NextPress/media/actions");

const UPLOAD = { filename: "cat.jpg", contentType: "image/jpeg", size: 1000 };

beforeEach(() => {
  vi.clearAllMocks();
  guards.canCurrentUserUploadMedia.mockResolvedValue({ authorId: "u1" });
  uploads.createMediaUpload.mockResolvedValue({ mediaId: 7, uploadId: "u-1" });
  storage.presignUpload.mockResolvedValue("https://r2.test/signed");
});

test("the ticket carries the derived sizes, without the original", async () => {
  const result = await requestUpload(UPLOAD);

  expect(result).toMatchObject({ ok: true });
  expect(storage.presignUpload.mock.calls[0][5]).toBe("public");
  if (!result.ok) return;

  expect(result.ticket.headers["x-amz-meta-sizes"]).toBe("large=1200,thumb=400");
  expect(result.ticket.headers["x-amz-meta-uploadid"]).toBe("u-1");
});

test("the ticket carries the create-only header that the URL signs", async () => {
  const result = await requestUpload(UPLOAD);
  if (!result.ok) throw new Error("expected a ticket");

  expect(result.ticket.headers["If-None-Match"]).toBe("*");
});

test("the signer is given the same sizes that the ticket returns", async () => {
  const result = await requestUpload(UPLOAD);
  if (!result.ok) throw new Error("expected a ticket");

  expect(storage.presignUpload.mock.calls[0][4]).toBe("large=1200,thumb=400");
  expect(result.ticket.headers["x-amz-meta-sizes"]).toBe("large=1200,thumb=400");
});

test.each(["video/mp4", "video/webm"])("a %s upload is signed", async (contentType) => {
  const result = await requestUpload({ filename: "clip", contentType, size: 50 * 1024 * 1024 });

  expect(result).toMatchObject({ ok: true });
});

test("a quicktime video is refused", async () => {
  const result = await requestUpload({ filename: "clip.mov", contentType: "video/quicktime", size: 1000 });

  expect(result).toMatchObject({ ok: false });
  expect(uploads.createMediaUpload).not.toHaveBeenCalled();
});

test("an svg above its cap is refused with the cap in KB", async () => {
  const result = await requestUpload({ filename: "logo.svg", contentType: "image/svg+xml", size: 256 * 1024 + 1 });

  expect(result).toMatchObject({ ok: false, rejected: "File is larger than 256KB." });
});

test("a video above 50 MB is refused before a record is made", async () => {
  const result = await requestUpload({ filename: "clip.mp4", contentType: "video/mp4", size: 50 * 1024 * 1024 + 1 });

  expect(result).toMatchObject({ ok: false, rejected: "File is larger than 50MB." });
  expect(uploads.createMediaUpload).not.toHaveBeenCalled();
});
