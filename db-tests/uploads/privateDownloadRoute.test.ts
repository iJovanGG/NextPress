import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
const storage = vi.hoisted(() => ({ presignPrivateGet: vi.fn() }));
vi.mock("NextPress/media/storage", () => storage);

// The fake session: whether anyone is signed in, and whether that user manages forms.
let signedIn = true;
let managesForms = true;
vi.mock("NextPress/authentication/currentUser", () => ({ isLoggedIn: async () => signedIn }));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserManageForms: async () => managesForms }));

const { GET } = await import("../../app/cpanel/uploads/form/[uploadId]/route");
const { createFileUpload } = await import("NextPress/db/queries/fileUploads");

async function insertUpload(visibility: "public" | "private", uploadType = "form"): Promise<string> {
  const uploadId = await createFileUpload({
    key: "2026/11/folder/original.pdf",
    scope: "forms/7:cv",
    name: "cv.pdf",
    validUntil: new Date(Date.now() + 60_000),
    uploadType,
    visibility,
  });
  const fileData = { name: "cv.pdf", mimeType: "application/pdf", size: 10, key: "2026/11/folder/original.pdf" };
  await rawTestSql`
    update file_uploads set status = 'committed', file_data = ${JSON.stringify(fileData)}::jsonb where id = ${uploadId}
  `;
  return uploadId;
}

function open(uploadId: string): Promise<Response> {
  return GET(new Request(`http://localhost/cpanel/uploads/form/${uploadId}`), {
    params: Promise.resolve({ uploadId }),
  });
}

beforeEach(async () => {
  signedIn = true;
  managesForms = true;
  vi.clearAllMocks();
  storage.presignPrivateGet.mockResolvedValue("https://r2.test/signed?x=1");
  await truncateAll();
});

afterAll(closeTestDb);

test("a user who manages forms is redirected to the link, with no cache and a TTL of 60 seconds", async () => {
  const uploadId = await insertUpload("private");

  const response = await open(uploadId);

  expect(response.status).toBe(302);
  expect(response.headers.get("Location")).toBe("https://r2.test/signed?x=1");
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(storage.presignPrivateGet).toHaveBeenCalledWith("2026/11/folder/original.pdf", "cv.pdf", 60);
});

test("a guest goes to the login page", async () => {
  signedIn = false;
  const uploadId = await insertUpload("private");

  await expect(open(uploadId)).rejects.toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;.*\/login;/) });
  expect(storage.presignPrivateGet).not.toHaveBeenCalled();
});

test("a user without the manage forms capability gets a 404", async () => {
  managesForms = false;
  const uploadId = await insertUpload("private");

  await expect(open(uploadId)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  expect(storage.presignPrivateGet).not.toHaveBeenCalled();
});

test.each([
  ["an unknown id", async () => "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f"],
  ["an id that is not a uuid", async () => "nope"],
  ["a public upload", () => insertUpload("public")],
  ["a private upload of another type", () => insertUpload("private", "profile")],
])("%s gets a 404", async (_name, makeId) => {
  const uploadId = await makeId();

  await expect(open(uploadId)).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
});
