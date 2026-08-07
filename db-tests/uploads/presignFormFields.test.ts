import { afterAll, beforeEach, expect, test, vi } from "vitest";
import type { FileUploadFormControl, StoredFormField } from "NextPress/forms/shared/formTypes";
import { closeTestDb, testDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

// The real signer, wrapped so one test can make it fail.
vi.mock("NextPress/media/storage", async (importOriginal) => {
  const original = await importOriginal<typeof import("NextPress/media/storage")>();
  return { ...original, presignUpload: vi.fn(original.presignUpload) };
});

const { presignNextpressFormFields } = await import("NextPress/uploads/presignFormFields");
const storage = await import("NextPress/media/storage");
const { fileUploads } = await import("NextPress/db/schema/fileUploads");

const MB = 1024 * 1024;

const FILE_CONTROL: Omit<FileUploadFormControl, "name"> = {
  type: "fileupload",
  fileTypes: ["application/pdf", "image/png"],
  maxFileSize: 2 * MB,
  sizeVariants: { medium: 640 },
  uploadLocation: "forms/7",
  uploadValidTime: 1800,
  multiple: true,
  maxFiles: 2,
};

function field(name: string, control: Record<string, unknown>, required = false): StoredFormField {
  return { label: name, control: { ...control, name, required } as StoredFormField["control"] };
}

const FIELDS = [
  field("email", { type: "text", inputType: "email" }, true),
  field("cv", FILE_CONTROL, true),
];

const PDF = { name: "C:\\fakepath\\cv.pdf", type: "application/pdf", size: 1000 };
const PNG = { name: "photo.png", type: "image/png", size: 2000 };

async function storedUploads() {
  return testDb.select().from(fileUploads);
}

beforeEach(truncateAll);

afterAll(closeTestDb);

test("a failed field returns the field errors and creates no upload", async () => {
  const result = await presignNextpressFormFields({ name: "job-application", fields: FIELDS }, { email: "nope", cv: [{ ...PDF, type: "image/jpeg" }] });

  expect(result).toEqual({
    ok: false,
    fieldErrors: {
      email: "Must be an email address.",
      cv: "The file cv.pdf has a type that this field does not accept.",
    },
  });
  expect(await storedUploads()).toEqual([]);
});

test("a required file field with no files fails", async () => {
  const result = await presignNextpressFormFields({ name: "job-application", fields: FIELDS }, { email: "a@example.com" });

  expect(result).toEqual({ ok: false, fieldErrors: { cv: "This field is required." } });
});

test("valid fields get one ticket for each file, in order, with its record", async () => {
  const before = Date.now();

  const result = await presignNextpressFormFields({ name: "job-application", fields: FIELDS }, { email: "a@example.com", cv: [PDF, PNG] });

  if (!result.ok) throw new Error("expected tickets");
  const [pdfTicket, pngTicket] = result.tickets.cv;
  const byId = new Map((await storedUploads()).map((upload) => [upload.id, upload]));
  const pdfUpload = byId.get(pdfTicket.uploadId)!;

  expect(byId.size).toBe(2);
  expect(pdfUpload).toMatchObject({
    scope: "job-application:cv",
    status: "pending",
    uploadType: "form",
    visibility: "public",
    fileData: { name: "cv.pdf" },
  });
  expect(pdfUpload.key).toMatch(/^forms\/7\/[0-9a-f-]{36}\/original\.pdf$/);
  expect(byId.get(pngTicket.uploadId)!.key).toMatch(/\/original\.png$/);
  expect(pdfUpload.validUntil!.getTime()).toBeGreaterThanOrEqual(before + 1800 * 1000);
  expect(pdfUpload.validUntil!.getTime()).toBeLessThan(Date.now() + 1800 * 1000 + 1000);

  expect(pdfTicket.uploadUrl).toContain(pdfUpload.key);
  expect(pdfTicket.headers).toEqual({
    "Content-Type": "application/pdf",
    "If-None-Match": "*",
    "x-amz-meta-uploadid": pdfTicket.uploadId,
    "x-amz-meta-sizes": "medium=640",
  });
});

test("a field with no variants signs empty sizes, and an empty optional field gets no tickets", async () => {
  const single = { ...FILE_CONTROL, sizeVariants: undefined, multiple: false, maxFiles: undefined };
  const fields = [field("cv", single), field("photo", { ...FILE_CONTROL, uploadLocation: "forms/7" })];

  const result = await presignNextpressFormFields({ name: "job-application", fields }, { cv: [PDF] });

  if (!result.ok) throw new Error("expected tickets");
  expect(result.tickets.cv[0].headers["x-amz-meta-sizes"]).toBe("");
  expect(result.tickets.photo).toEqual([]);
});

test.each(["/forms/7", "forms/7/", "forms/../x", "forms//7", "Forms/7", ""])(
  "an unsafe upload location %j throws",
  async (uploadLocation) => {
    const fields = [field("cv", { ...FILE_CONTROL, uploadLocation })];

    await expect(presignNextpressFormFields({ name: "job-application", fields }, { cv: [PDF] })).rejects.toThrow(/unsafe upload location/);
  }
);

test.each(["", "1form", "job application", "job/application"])("an invalid form name %j throws", async (name) => {
  await expect(presignNextpressFormFields({ name, fields: FIELDS }, { cv: [PDF] })).rejects.toThrow(/form name/);
});

test("a failure of the signer returns the fixed error and leaves the pending records", async () => {
  vi.mocked(storage.presignUpload).mockRejectedValueOnce(new Error("R2 is down"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);

  const result = await presignNextpressFormFields({ name: "job-application", fields: FIELDS }, { email: "a@example.com", cv: [PDF] });

  expect(result).toEqual({ ok: false, error: "The files could not be prepared." });
  expect(await storedUploads()).toMatchObject([{ status: "pending" }]);
});

const PRIVATE_FIELDS = [field("cv", { ...FILE_CONTROL, private: true, uploadType: "form" })];

function visibilityOfLastPut(): string {
  const [, , , , , visibility] = vi.mocked(storage.presignUpload).mock.calls.at(-1)!;
  return visibility;
}

test("a private field writes private rows with its type and signs the PUT as private", async () => {
  const result = await presignNextpressFormFields({ name: "job-application", fields: PRIVATE_FIELDS }, { cv: [PDF] });

  if (!result.ok) throw new Error("expected tickets");
  expect(await storedUploads()).toMatchObject([{ visibility: "private", uploadType: "form" }]);
  expect(visibilityOfLastPut()).toBe("private");
});

test("a private field keeps the type that its config sets", async () => {
  const fields = [field("cv", { ...FILE_CONTROL, private: true, uploadType: "profile:cv" })];

  await presignNextpressFormFields({ name: "job-application", fields }, { cv: [PDF] });

  expect(await storedUploads()).toMatchObject([{ uploadType: "profile:cv", visibility: "private" }]);
});

test("a public field signs the PUT as public and writes the type form", async () => {
  await presignNextpressFormFields({ name: "job-application", fields: FIELDS }, { email: "a@example.com", cv: [PDF] });

  expect(await storedUploads()).toMatchObject([{ visibility: "public", uploadType: "form" }]);
  expect(visibilityOfLastPut()).toBe("public");
});

test("a public field may set its own type", async () => {
  const fields = [field("cv", { ...FILE_CONTROL, uploadType: "gallery" })];

  await presignNextpressFormFields({ name: "job-application", fields }, { cv: [PDF] });

  expect(await storedUploads()).toMatchObject([{ uploadType: "gallery", visibility: "public" }]);
});

test("a private field with no type throws before any row is written", async () => {
  const fields = [field("cv", { ...FILE_CONTROL, private: true })];

  await expect(presignNextpressFormFields({ name: "job-application", fields }, { cv: [PDF] })).rejects.toThrow(/has no upload type/);
  expect(await storedUploads()).toEqual([]);
});

test.each(["Form", "a b", "form/x", "", "a_b"])("an unsafe upload type %j throws", async (uploadType) => {
  const fields = [field("cv", { ...FILE_CONTROL, private: true, uploadType })];

  await expect(presignNextpressFormFields({ name: "job-application", fields }, { cv: [PDF] })).rejects.toThrow(/unsafe upload type/);
  expect(await storedUploads()).toEqual([]);
});

test("the upload type media throws", async () => {
  const fields = [field("cv", { ...FILE_CONTROL, uploadType: "media" })];

  await expect(presignNextpressFormFields({ name: "job-application", fields }, { cv: [PDF] })).rejects.toThrow(/"media"/);
});

test("the config does not compile when a private field has no type", () => {
  // @ts-expect-error A private control must set its upload type.
  const control: FileUploadFormControl = { ...FILE_CONTROL, name: "cv", private: true };

  expect(control.private).toBe(true);
});
