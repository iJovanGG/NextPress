import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, storeOldStoreSubmissionOff, truncateAll } from "../client";

// From the prepare to the stored submission, with the real routes and the test database.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// The tasks run at once, and each test waits for the tasks of the test before it.
const afterTasks = vi.hoisted(() => [] as unknown[]);
vi.mock("next/server", () => ({ after: (task: () => unknown) => void afterTasks.push(task()) }));
vi.mock("NextPress/media/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("NextPress/media/config")>()),
  publicUrl: (key: string) => `https://cdn.test/${key}`,
}));

// The params of each mail, as the templates get them.
const mails = vi.hoisted(() => [] as { mailName: string; params: Record<string, string> }[]);
vi.mock("NextPress/mail/nextpressMail", () => ({
  nextpressMail: async (mail: { mailName: string; params: Record<string, string> }) => void mails.push(mail),
}));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserManageForms: async () => true }));
vi.mock("NextPress/authentication/currentUser", () => ({ currentUser: async () => undefined }));

const { saveFormAction, createFormAction } = await import("../../app/cpanel/(panel)/forms/actions");
const { prepareForm, submitForm } = await import("NextPress/forms/actions");
const { POST: postResult } = await import("../../app/api/media/result/route");
const { DEFAULT_FORM_OPTIONS } = await import("NextPress/forms/shared/formOptions");
const { purgeAllForms } = await import("NextPress/forms/server/formCache");
const { clearUploadConfirmations } = await import("NextPress/uploads/uploadConfirmationCache");

const FILE_CONTROL = {
  type: "fileupload",
  fileTypes: ["application/pdf", "image/png"],
  maxFileSize: 2 * 1024 * 1024,
  uploadValidTime: 3600,
  multiple: true,
  maxFiles: 2,
};

const BASE = { label: "Field", sendInSubmit: true };

const FIELDS = [
  { ...BASE, control: { type: "text", name: "email", required: true, inputType: "email", default: "" } },
  { ...BASE, control: { ...FILE_CONTROL, name: "cv" } },
  { ...BASE, control: { ...FILE_CONTROL, name: "photo", multiple: false, maxFiles: undefined } },
];

const PDF = { name: "cv.pdf", type: "application/pdf", size: 1000 };

async function formWith(options: Record<string, unknown> = {}, fields: unknown[] = FIELDS): Promise<number> {
  const created = await createFormAction("Jobs");
  if (!created.ok) throw new Error(created.error);
  const { id } = created.form;
  const saved = await saveFormAction({
    id,
    title: "Jobs",
    name: "jobs",
    submitLabel: "Send",
    fields,
    options: { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com", ...options },
  });
  if (!saved.ok) throw new Error(saved.error);
  return id;
}

async function preparedIds(formId: number, files: Record<string, unknown[]>): Promise<Record<string, string[]>> {
  const prepared = await prepareForm({ formId, values: { email: "ana@example.com", ...files }, honeypot: "" });
  if (!prepared.ok) throw new Error(JSON.stringify(prepared));
  const ids: Record<string, string[]> = {};
  for (const [name, tickets] of Object.entries(prepared.tickets)) ids[name] = tickets.map((ticket) => ticket.uploadId);
  return ids;
}

async function keyOf(uploadId: string): Promise<string> {
  const [found] = await rawTestSql`select key from file_uploads where id = ${uploadId}`;
  return found.key;
}

async function verify(uploadId: string, mimeType = "application/pdf", size = 900): Promise<void> {
  const body = { uploadId, status: "ready", key: await keyOf(uploadId), mimeType, size };
  await postResult(
    new Request("http://test.local/api/media/result", {
      method: "POST",
      headers: { "x-nextpress-upload-secret": "secret" },
      body: JSON.stringify(body),
    })
  );
}

function submit(formId: number, values: Record<string, unknown>) {
  return submitForm({ formId, values: { email: "ana@example.com", ...values }, honeypot: "" });
}

async function statusesOf(uploadIds: string[]): Promise<string[]> {
  const rows = await rawTestSql`select id, status from file_uploads`;
  const byId = new Map(rows.map((row) => [row.id, row.status]));
  return uploadIds.map((uploadId) => byId.get(uploadId));
}

function valuesByName(fields: { name: string; value: unknown }[]): Record<string, unknown> {
  return Object.fromEntries(fields.map((field) => [field.name, field.value]));
}

async function storedValues(): Promise<unknown[]> {
  const rows = await rawTestSql`select fields from form_submissions order by id`;
  return rows.map((row) => valuesByName(row.fields));
}

beforeEach(async () => {
  process.env.NEXTPRESS_MEDIA_SECRET = "secret";
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  clearUploadConfirmations();
  await Promise.all(afterTasks.splice(0));
  mails.length = 0;
  await truncateAll();
  purgeAllForms();
});

afterAll(closeTestDb);

async function storedFile(uploadId: string) {
  return { uploadId, name: "cv.pdf", key: await keyOf(uploadId) };
}

test("a submit with verified uploads commits them and stores the committed files in order", async () => {
  const formId = await formWith();
  const { cv, photo } = await preparedIds(formId, { cv: [PDF, PDF], photo: [PDF] });
  for (const uploadId of [...cv, ...photo]) await verify(uploadId);

  expect(await submit(formId, { cv, photo })).toEqual({ ok: true });

  expect(await statusesOf([...cv, ...photo])).toEqual(["committed", "committed", "committed"]);
  const files = { cv: [await storedFile(cv[0]), await storedFile(cv[1])], photo: [await storedFile(photo[0])] };
  expect(await storedValues()).toEqual([{ email: "ana@example.com", ...files }]);
  const links = await rawTestSql`select upload_id from form_submission_uploads order by upload_id`;
  expect(links.map((link) => link.upload_id)).toEqual([...cv, ...photo].sort());
});

test("a submit with no files stores empty file fields", async () => {
  const formId = await formWith();

  expect(await submit(formId, {})).toEqual({ ok: true });
  expect(await storedValues()).toEqual([{ email: "ana@example.com", cv: [], photo: [] }]);
});

test("an upload that is not verified rolls back the commit and the submission", async () => {
  const formId = await formWith();
  const { cv, photo } = await preparedIds(formId, { cv: [PDF], photo: [PDF] });
  await verify(cv[0]);

  const result = await submit(formId, { cv, photo });

  expect(result).toEqual({ ok: false, fieldErrors: { photo: "The file cv.pdf is not ready." } });
  expect(await statusesOf([...cv, ...photo])).toEqual(["ready", "pending"]);
  expect(await storedValues()).toEqual([]);
});

test("an upload of another field is refused", async () => {
  const formId = await formWith();
  const { cv } = await preparedIds(formId, { cv: [PDF] });
  await verify(cv[0]);

  const result = await submit(formId, { photo: cv });

  expect(result).toEqual({ ok: false, fieldErrors: { photo: "A file was not found. Upload it again." } });
  expect(await statusesOf(cv)).toEqual(["ready"]);
});

test("a verified type that the field does not accept is refused", async () => {
  const formId = await formWith();
  const { cv } = await preparedIds(formId, { cv: [PDF] });
  await verify(cv[0], "image/jpeg");

  const result = await submit(formId, { cv });

  expect(result).toEqual({ ok: false, fieldErrors: { cv: "The file cv.jpg has a type that this field does not accept." } });
  expect(await storedValues()).toEqual([]);
});

test("a verified size over the limit of the field is refused", async () => {
  const formId = await formWith();
  const { cv } = await preparedIds(formId, { cv: [PDF] });
  await verify(cv[0], "application/pdf", 3 * 1024 * 1024);

  const result = await submit(formId, { cv });

  expect(result).toEqual({ ok: false, fieldErrors: { cv: expect.stringMatching(/^The file cv\.pdf is larger than/) } });
  expect(await statusesOf(cv)).toEqual(["ready"]);
  expect(await storedValues()).toEqual([]);
});

test("an upload past its deadline rolls back the other commits", async () => {
  const formId = await formWith();
  const { cv, photo } = await preparedIds(formId, { cv: [PDF], photo: [PDF] });
  for (const uploadId of [...cv, ...photo]) await verify(uploadId);
  await rawTestSql`update file_uploads set valid_until = now() - interval '1 minute' where id = ${photo[0]}`;

  const result = await submit(formId, { cv, photo });

  expect(result).toEqual({ ok: false, fieldErrors: { photo: "The time to send a file is over. Upload it again." } });
  expect(await statusesOf([...cv, ...photo])).toEqual(["ready", "ready"]);
  expect(await storedValues()).toEqual([]);
});

test("a form with the old storeSubmission off still commits the files and stores the submission", async () => {
  const formId = await formWith();
  await storeOldStoreSubmissionOff(formId);
  purgeAllForms();
  const { cv } = await preparedIds(formId, { cv: [PDF] });
  await verify(cv[0]);

  expect(await submit(formId, { cv })).toEqual({ ok: true });
  expect(await statusesOf(cv)).toEqual(["committed"]);
  expect(await storedValues()).toHaveLength(1);
});

test("the notify mail links each file, and the confirmation mail names it only", async () => {
  const formId = await formWith({ sendConfirmation: true, confirmationField: "email" });
  const { cv } = await preparedIds(formId, { cv: [PDF] });
  await verify(cv[0]);

  await submit(formId, { cv });
  await vi.waitFor(() => expect(mails).toHaveLength(2));

  const fieldsOf = (kind: string) => mails.find((mail) => mail.mailName === `form:${formId}:${kind}`)?.params.fields;
  const key = await keyOf(cv[0]);
  expect(fieldsOf("notify")).toContain(`Field: cv.pdf (https://cdn.test/${key})`);
  expect(fieldsOf("confirmation")).toContain("Field: cv.pdf");
  expect(fieldsOf("confirmation")).not.toContain("https://");
});

const PRIVATE_FIELDS = [
  ...FIELDS,
  { ...BASE, control: { ...FILE_CONTROL, name: "scan", multiple: false, maxFiles: undefined, private: true, uploadType: "form" } },
];

test("the notify mail links a private file to the cpanel route with the site URL, and a public file to its public URL", async () => {
  vi.stubEnv("DOMAIN_URL", "https://site.test/");
  const formId = await formWith({ sendConfirmation: true, confirmationField: "email" }, PRIVATE_FIELDS);
  const { cv, scan } = await preparedIds(formId, { cv: [PDF], scan: [PDF] });
  await verify(cv[0]);
  await verify(scan[0]);

  await submit(formId, { cv, scan });
  await vi.waitFor(() => expect(mails).toHaveLength(2));

  const fieldsOf = (kind: string) => mails.find((mail) => mail.mailName === `form:${formId}:${kind}`)?.params.fields;
  expect(fieldsOf("notify")).toContain(`Field: cv.pdf (https://cdn.test/${await keyOf(cv[0])})`);
  expect(fieldsOf("notify")).toContain(`Field: cv.pdf (https://site.test/cpanel/uploads/form/${scan[0]})`);
  expect(fieldsOf("confirmation")).not.toContain("https://");
  vi.unstubAllEnvs();
});

test("a private file is stored as private, and a public file is stored without the mark", async () => {
  const formId = await formWith({}, PRIVATE_FIELDS);
  const { cv, scan } = await preparedIds(formId, { cv: [PDF], scan: [PDF] });
  await verify(cv[0]);
  await verify(scan[0]);

  await submit(formId, { cv, scan });

  expect(await storedValues()).toEqual([
    expect.objectContaining({
      cv: [await storedFile(cv[0])],
      scan: [{ ...(await storedFile(scan[0])), private: true }],
    }),
  ]);
});
