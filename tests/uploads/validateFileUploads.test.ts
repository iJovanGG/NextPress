import { expect, test } from "vitest";
import { validateFileUploads } from "NextPress/uploads/validateFileUploads";
import type { FileUpload } from "NextPress/db/queries/fileUploads";

const SCOPE = "forms:7:cv";
const MB = 1024 * 1024;

const CONFIG = {
  fileTypes: ["application/pdf", "image/png"],
  maxFileSize: 8 * MB,
  multiple: true,
  maxFiles: 2,
};

const ID_A = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const ID_B = "7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const ID_C = "8b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

function upload(id: string, change: Partial<FileUpload> = {}, size = MB, mimeType = "application/pdf"): FileUpload {
  return {
    id,
    mediaId: null,
    key: `forms/7/${id}/original.pdf`,
    scope: SCOPE,
    status: "ready",
    visibility: "public",
    uploadType: "form",
    validUntil: new Date(),
    fileData: { name: "cv.pdf", mimeType, size, key: `forms/7/${id}/original.pdf` },
    ...change,
  };
}

test("ready uploads of the scope, type and size pass", () => {
  const uploads = [upload(ID_A), upload(ID_B, {}, 4 * MB, "image/png")];

  expect(validateFileUploads(CONFIG, [ID_A, ID_B], uploads, SCOPE)).toBeUndefined();
});

test.each<[string, string[], FileUpload[]]>([
  ["an id that the lock did not find", [ID_A, ID_B], [upload(ID_A)]],
  ["an upload of another scope", [ID_A], [upload(ID_A, { scope: "forms:7:photo" })]],
  ["a media upload, which has no scope", [ID_A], [upload(ID_A, { scope: null, fileData: null })]],
  ["a pending upload", [ID_A], [upload(ID_A, { status: "pending", fileData: { name: "cv.pdf" } })]],
  ["a committed upload", [ID_A], [upload(ID_A, { status: "committed" })]],
  ["a type that the field does not accept", [ID_A], [upload(ID_A, {}, MB, "image/jpeg")]],
  ["a file over the field limit", [ID_A], [upload(ID_A, {}, 9 * MB)]],
  ["an image over the type limit but under the field limit", [ID_A], [upload(ID_A, {}, 6 * MB, "image/png")]],
  ["more files than the field takes", [ID_A, ID_B, ID_C], [upload(ID_A), upload(ID_B), upload(ID_C)]],
  ["an id that is not a uuid", ["nope"], []],
  ["the same id twice", [ID_A, ID_A], [upload(ID_A)]],
])("refuses %s", (_name, uploadIds, uploads) => {
  expect(validateFileUploads(CONFIG, uploadIds, uploads, SCOPE)).toEqual(expect.any(String));
});

test("a single-file field refuses a second file", () => {
  const single = { ...CONFIG, multiple: false, maxFiles: undefined };

  expect(validateFileUploads(single, [ID_A, ID_B], [upload(ID_A), upload(ID_B)], SCOPE)).toEqual(expect.any(String));
});
