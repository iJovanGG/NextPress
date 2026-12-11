import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, seedUser, truncateAll, whileOutboxInsertsFail } from "../client";

// The setup inserts uploads and submissions directly. Only the folder delete of the bucket is replaced.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const storage = vi.hoisted(() => ({ deleteUploadFolder: vi.fn() }));
vi.mock("NextPress/media/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("NextPress/media/storage")>()),
  deleteUploadFolder: storage.deleteUploadFolder,
}));

let allowed = true;
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageForms: async () => allowed,
}));

const { createFormAction, deleteFormAction, deleteFormSubmissionAction, deleteFormSubmissionsAction } = await import(
  "../../app/cpanel/(panel)/forms/actions"
);
const { createFileUpload, createMediaUpload } = await import("NextPress/db/queries/fileUploads");
const { insertFormSubmission } = await import("NextPress/db/queries/formSubmissions");
const { registerUploadSweep } = await import("NextPress/uploads/uploadSweep");
const { UPLOAD_SWEEP_KEY } = await import("NextPress/uploads/uploadSweepWake");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");

import type { FileUploadStatus } from "NextPress/db/schema/fileUploads";

beforeEach(async () => {
  allowed = true;
  vi.clearAllMocks();
  storage.deleteUploadFolder.mockResolvedValue(undefined);
  await truncateAll();
});

afterEach(() => {
  delete process.env.NEXTPRESS_MULTI_INSTANCE;
  nextpressRegistries.cron.remove(UPLOAD_SWEEP_KEY);
});

afterAll(closeTestDb);

// The sweep job, stopped as an idle job is.
function stoppedSweep() {
  registerUploadSweep();
  const task = nextpressRegistries.cron.find(UPLOAD_SWEEP_KEY)!.runningCronJob;
  task.stop();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  return task;
}

async function newForm(): Promise<number> {
  const created = await createFormAction("Jobs");
  if (!created.ok) throw new Error(created.error);
  return created.form.id;
}

async function uploadWith(
  formId: number,
  status: FileUploadStatus,
  visibility: "public" | "private" = "public"
): Promise<string> {
  const uploadId = await createFileUpload({
    key: `forms/${formId}/${crypto.randomUUID()}/cv.pdf`,
    scope: `forms/${formId}:cv`,
    name: "cv.pdf",
    validUntil: new Date(Date.now() + 60_000),
    uploadType: "form",
    visibility,
  });
  await rawTestSql`update file_uploads set status = ${status} where id = ${uploadId}`;
  return uploadId;
}

async function submissionWith(formId: number, uploadIds: string[]): Promise<number> {
  const inserted = await insertFormSubmission({ formId, userId: undefined, fields: [], submittedBy: null, uploadIds });
  return inserted.id;
}

async function statusOf(uploadId: string): Promise<string> {
  const [found] = await rawTestSql`select status from file_uploads where id = ${uploadId}`;
  return found.status;
}

async function folderOf(uploadId: string): Promise<string> {
  const [found] = await rawTestSql`select key from file_uploads where id = ${uploadId}`;
  return found.key.slice(0, found.key.lastIndexOf("/"));
}

async function submissionIds(): Promise<number[]> {
  const rows = await rawTestSql`select id from form_submissions order by id`;
  return rows.map((row) => row.id);
}

test("a single delete removes the folders of its committed uploads and records them as deleted", async () => {
  const formId = await newForm();
  const first = await uploadWith(formId, "committed");
  const second = await uploadWith(formId, "committed");
  const id = await submissionWith(formId, [first, second]);

  expect(await deleteFormSubmissionAction(id)).toEqual({ ok: true });

  expect(await submissionIds()).toEqual([]);
  expect(await statusOf(first)).toBe("deleted");
  expect(await statusOf(second)).toBe("deleted");
  expect(storage.deleteUploadFolder.mock.calls).toEqual([
    [await folderOf(first), "public"],
    [await folderOf(second), "public"],
  ]);
});

test("a failed folder delete leaves the upload marked for the sweep, and the delete still succeeds", async () => {
  const formId = await newForm();
  const broken = await uploadWith(formId, "committed");
  const fine = await uploadWith(formId, "committed");
  const id = await submissionWith(formId, [broken, fine]);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  storage.deleteUploadFolder.mockRejectedValueOnce(new Error("bucket unreachable"));

  expect(await deleteFormSubmissionAction(id)).toEqual({ ok: true });

  expect(await submissionIds()).toEqual([]);
  expect(await statusOf(broken)).toBe("to_be_deleted");
  expect(await statusOf(fine)).toBe("deleted");
});

test("a delete does not change an upload of another status, of another submission or of the media library", async () => {
  const formId = await newForm();
  const ready = await uploadWith(formId, "ready");
  const kept = await uploadWith(formId, "committed");
  const id = await submissionWith(formId, [ready]);
  await submissionWith(formId, [kept]);
  await seedUser("author");
  const { uploadId: mediaUpload } = await createMediaUpload({
    key: "2026/11/abc/original.jpg",
    filename: "cat.jpg",
    mimeType: "image/jpeg",
    size: 1000,
    userId: "author",
  });

  await deleteFormSubmissionAction(id);

  expect(await statusOf(ready)).toBe("ready");
  expect(await statusOf(kept)).toBe("committed");
  expect(await statusOf(mediaUpload)).toBe("pending");
  expect(storage.deleteUploadFolder).not.toHaveBeenCalled();
});

test("a bulk delete deletes the listed submissions only, and removes their uploads", async () => {
  const formId = await newForm();
  const otherForm = await newForm();
  const first = await uploadWith(formId, "committed");
  const second = await uploadWith(formId, "committed");
  const other = await uploadWith(otherForm, "committed");
  const ids = [await submissionWith(formId, [first]), await submissionWith(formId, [second])];
  const otherId = await submissionWith(otherForm, [other]);

  expect(await deleteFormSubmissionsAction(ids)).toEqual({ ok: true });

  expect(await submissionIds()).toEqual([otherId]);
  expect(await statusOf(first)).toBe("deleted");
  expect(await statusOf(second)).toBe("deleted");
  expect(await statusOf(other)).toBe("committed");
  expect(storage.deleteUploadFolder).toHaveBeenCalledTimes(2);
});

test("a bulk delete rejects a user without manage_forms and ids that are not valid", async () => {
  const formId = await newForm();
  const upload = await uploadWith(formId, "committed");
  const id = await submissionWith(formId, [upload]);

  expect(await deleteFormSubmissionsAction(["1" as never])).toEqual({ ok: false, error: "The submissions are not valid." });
  allowed = false;
  expect(await deleteFormSubmissionsAction([id])).toEqual({ ok: false, error: "Not allowed." });
  expect(await deleteFormSubmissionAction(id)).toEqual({ ok: false, error: "Not allowed." });

  expect(await submissionIds()).toEqual([id]);
  expect(await statusOf(upload)).toBe("committed");
});

test("a form delete marks the committed uploads of all its submissions and deletes no folder", async () => {
  const formId = await newForm();
  const otherForm = await newForm();
  const first = await uploadWith(formId, "committed");
  const second = await uploadWith(formId, "committed");
  const other = await uploadWith(otherForm, "committed");
  await submissionWith(formId, [first]);
  await submissionWith(formId, [second]);
  await submissionWith(otherForm, [other]);

  expect(await deleteFormAction(formId)).toEqual({ ok: true });

  expect(await statusOf(first)).toBe("to_be_deleted");
  expect(await statusOf(second)).toBe("to_be_deleted");
  expect(await statusOf(other)).toBe("committed");
  expect(storage.deleteUploadFolder).not.toHaveBeenCalled();
});

test("a delete removes the folder of a private upload from the private bucket and of a public one from the public bucket", async () => {
  const formId = await newForm();
  const publicUpload = await uploadWith(formId, "committed", "public");
  const privateUpload = await uploadWith(formId, "committed", "private");
  const id = await submissionWith(formId, [publicUpload, privateUpload]);

  await deleteFormSubmissionAction(id);

  expect(storage.deleteUploadFolder.mock.calls).toEqual([
    [await folderOf(publicUpload), "public"],
    [await folderOf(privateUpload), "private"],
  ]);
  expect(await statusOf(privateUpload)).toBe("deleted");
});

test("a bulk delete removes the folders of private uploads from the private bucket", async () => {
  const formId = await newForm();
  const privateUpload = await uploadWith(formId, "committed", "private");
  const id = await submissionWith(formId, [privateUpload]);

  await deleteFormSubmissionsAction([id]);

  expect(storage.deleteUploadFolder.mock.calls).toEqual([[await folderOf(privateUpload), "private"]]);
});

test("a delete that marks uploads starts a stopped sweep", async () => {
  const formId = await newForm();
  const id = await submissionWith(formId, [await uploadWith(formId, "committed")]);
  const task = stoppedSweep();

  await deleteFormSubmissionAction(id);

  expect(task.getStatus()).not.toBe("stopped");
});

test("a bulk delete that marks uploads starts a stopped sweep", async () => {
  const formId = await newForm();
  const id = await submissionWith(formId, [await uploadWith(formId, "committed")]);
  const task = stoppedSweep();

  await deleteFormSubmissionsAction([id]);

  expect(task.getStatus()).not.toBe("stopped");
});

test("a delete that marks no upload leaves a stopped sweep stopped", async () => {
  const formId = await newForm();
  const id = await submissionWith(formId, []);
  const task = stoppedSweep();

  await deleteFormSubmissionAction(id);

  expect(task.getStatus()).toBe("stopped");
});

// The cascade marks the uploads of its submissions, and only the sweep removes them.
test("a form delete starts a stopped sweep", async () => {
  const formId = await newForm();
  await submissionWith(formId, [await uploadWith(formId, "committed")]);
  const task = stoppedSweep();

  await deleteFormAction(formId);

  expect(task.getStatus()).not.toBe("stopped");
});

async function wakeEvents(): Promise<unknown[]> {
  const rows = await rawTestSql`select payload from outbox_events where channel = 'cron_wake' order by id`;
  return rows.map((row) => row.payload);
}

test("a delete that marks uploads tells the other instances to wake the sweep", async () => {
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";
  const formId = await newForm();
  const id = await submissionWith(formId, [await uploadWith(formId, "committed")]);
  await rawTestSql`delete from outbox_events`;

  await deleteFormSubmissionAction(id);

  expect(await wakeEvents()).toEqual([{ jobKey: UPLOAD_SWEEP_KEY }]);
});

test("a delete that marks no upload records no event", async () => {
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";
  const formId = await newForm();
  const id = await submissionWith(formId, []);
  await rawTestSql`delete from outbox_events`;

  await deleteFormSubmissionAction(id);

  expect(await wakeEvents()).toEqual([]);
});

test("a form delete tells the other instances to wake the sweep", async () => {
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";
  const formId = await newForm();
  await submissionWith(formId, [await uploadWith(formId, "committed")]);
  await rawTestSql`delete from outbox_events`;

  await deleteFormAction(formId);

  expect(await wakeEvents()).toEqual([{ jobKey: UPLOAD_SWEEP_KEY }]);
});

// The event is part of the delete, so the marked uploads are never left without a wake.
test("a delete and its event are saved together", async () => {
  process.env.NEXTPRESS_MULTI_INSTANCE = "1";
  const formId = await newForm();
  const id = await submissionWith(formId, [await uploadWith(formId, "committed")]);

  await whileOutboxInsertsFail(async () => {
    await expect(deleteFormSubmissionAction(id)).rejects.toThrow();
  });

  expect(await submissionIds()).toEqual([id]);
});
