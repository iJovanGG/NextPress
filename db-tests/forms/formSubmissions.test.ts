import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, storeOldStoreSubmissionOff, seedUser, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// after() needs a request scope, and these tests send no mail.
vi.mock("next/server", () => ({ after: () => {} }));

let allowed = true;
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageForms: async () => allowed,
}));

let signedIn: { userId: string; userRole: string } | undefined;
vi.mock("NextPress/authentication/currentUser", () => ({ currentUser: async () => signedIn }));

const {
  saveFormAction,
  createFormAction,
  deleteFormAction,
  fetchFormSubmissions,
  deleteFormSubmissionAction,
  acknowledgeFormSubmissionAction,
  acknowledgeFormSubmissionsAction,
} = await import(
  "../../app/cpanel/(panel)/forms/actions"
);
const { submitForm } = await import("NextPress/forms/actions");
const { DEFAULT_FORM_OPTIONS } = await import("NextPress/forms/shared/formOptions");
const { purgeAllForms } = await import("NextPress/forms/server/formCache");

beforeEach(async () => {
  allowed = true;
  signedIn = undefined;
  await truncateAll();
  purgeAllForms();
});

afterAll(closeTestDb);

const FIELDS = [
  {
    label: "Email",
    sendInSubmit: true,
    control: { type: "text", name: "email", required: true, inputType: "email", default: "" },
  },
  { label: "Agree", sendInSubmit: false, control: { type: "boolean", name: "agree", required: true } },
];

const CONTACT = { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com" };

async function formWith(options: Record<string, unknown> = {}): Promise<number> {
  const created = await createFormAction("Contact");
  if (!created.ok) throw new Error(created.error);

  const { id } = created.form;
  const saved = await saveFormAction({
    id,
    title: "Contact",
    name: "contact",
    submitLabel: "Send",
    fields: FIELDS,
    options: { ...CONTACT, ...options },
  });
  if (!saved.ok) throw new Error(saved.error);
  return id;
}

function payload(formId: number, values: Record<string, unknown> = { email: "ana@example.com", agree: true }) {
  return { formId, values, honeypot: "" };
}

function valuesByName(fields: { name: string; value: unknown }[]): Record<string, unknown> {
  return Object.fromEntries(fields.map((field) => [field.name, field.value]));
}

async function storedValues(): Promise<unknown[]> {
  const rows = await rawTestSql`select fields from form_submissions order by id`;
  return rows.map((row) => valuesByName(row.fields));
}

test("a valid submit stores the values sent in submit", async () => {
  const formId = await formWith();

  const result = await submitForm(payload(formId));

  expect(result).toEqual({ ok: true });
  expect(await storedValues()).toEqual([{ email: "ana@example.com" }]);
});

test("a submit stores the values although the stored options still have the old storeSubmission off", async () => {
  const formId = await formWith();
  await storeOldStoreSubmissionOff(formId);
  purgeAllForms();

  expect(await submitForm(payload(formId))).toEqual({ ok: true });
  expect(await storedValues()).toEqual([{ email: "ana@example.com" }]);
});

test("a submit of a signed-in visitor stores the user id", async () => {
  const formId = await formWith();
  signedIn = { userId: await seedUser("visitor"), userRole: "subscriber" };

  await submitForm(payload(formId));

  const rows = await rawTestSql`select user_id from form_submissions`;
  expect(rows.map((row) => row.user_id)).toEqual(["visitor"]);
});

test("a filled honeypot returns ok, stores nothing and writes a log line", async () => {
  const formId = await formWith();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  const result = await submitForm({ ...payload(formId), honeypot: "http://spam.example" });

  expect(result).toEqual({ ok: true });
  expect(await storedValues()).toEqual([]);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining(`honeypot check failed on "contact" (id ${formId})`));
  warn.mockRestore();
});

test("a submit with no honeypot field is a bot: it returns ok, stores nothing and writes a log line", async () => {
  const formId = await formWith();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { honeypot: _honeypot, ...noHoneypot } = payload(formId);

  const result = await submitForm(noHoneypot as never);

  expect(result).toEqual({ ok: true });
  expect(await storedValues()).toEqual([]);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining(`honeypot check failed on "contact" (id ${formId})`));
  warn.mockRestore();
});

test("values that fail a check return the field errors and store nothing", async () => {
  const formId = await formWith();

  const result = await submitForm(payload(formId, { email: "nope" }));

  // The agreement is not sent, so only the browser checks it.
  expect(result).toEqual({ ok: false, fieldErrors: { email: "Must be an email address." } });
  expect(await storedValues()).toEqual([]);
});

test("a submit of an unknown form returns a general error", async () => {
  expect(await submitForm(payload(999))).toEqual({ ok: false, error: "This form no longer exists." });
  expect(await submitForm("nope" as never)).toEqual({ ok: false, error: "This form no longer exists." });
});

test("a custom form is checked but not stored", async () => {
  const formId = await formWith({ type: "custom", targetUrl: "/api/x" });

  expect(await submitForm(payload(formId))).toEqual({ ok: true });
  expect(await storedValues()).toEqual([]);
});

const SNAPSHOT_FIELDS = [
  { label: "", sendInSubmit: true, control: { type: "text", name: "nick", required: false, default: "" } },
  { label: "Email", sendInSubmit: true, control: { type: "text", name: "email", required: false, inputType: "email", default: "" } },
  { label: "Day", sendInSubmit: true, control: { type: "date", name: "day", required: false } },
  { label: "Note", sendInSubmit: true, control: { type: "textarea", name: "note", required: false, default: "" } },
  { label: "Agree", sendInSubmit: false, control: { type: "boolean", name: "agree", required: true } },
];

const SNAPSHOT_VALUES = { nick: "an", email: "ana@x.io", day: "2026-11-26", note: "hi", agree: true };

const SNAPSHOT = [
  { name: "nick", label: "nick", type: "text", value: "an" },
  { name: "email", label: "Email", type: "text", value: "ana@x.io" },
  { name: "day", label: "Day", type: "date", value: "2026-11-26" },
  { name: "note", label: "Note", type: "textarea", value: "hi" },
];

test("a submit stores each sent field with its label, control type and value, in the order of the form", async () => {
  const formId = await formWithFields(SNAPSHOT_FIELDS);

  expect(await submitForm(payload(formId, SNAPSHOT_VALUES))).toEqual({ ok: true });

  const rows = await rawTestSql`select fields, submitted_by from form_submissions`;
  expect(rows).toEqual([{ fields: SNAPSHOT, submitted_by: "ana@x.io" }]);
});

test("a change of the form after a submit does not change the listed submission", async () => {
  const formId = await formWithFields(SNAPSHOT_FIELDS);
  await submitForm(payload(formId, SNAPSHOT_VALUES));
  const before = await onlySubmission(formId);

  // A label change, a rename, a type change and a removal. No email field is left.
  const changed = [
    { label: "Mail", sendInSubmit: true, control: { type: "text", name: "email", required: false, default: "" } },
    { label: "Alias", sendInSubmit: true, control: { type: "text", name: "alias", required: false, default: "" } },
    { label: "Day", sendInSubmit: true, control: { type: "text", name: "day", required: false, default: "" } },
  ];
  const saved = await saveFormAction({ id: formId, title: "Mail", name: "mail", submitLabel: "Send", fields: changed, options: CONTACT });
  if (!saved.ok) throw new Error(saved.error);

  const after = await onlySubmission(formId);
  expect(after).toEqual(before);
  expect(after).toMatchObject({ fields: SNAPSHOT, submittedBy: "ana@x.io" });
});

test("the submission list is newest first and pages", async () => {
  const formId = await formWith();
  for (const email of ["a@x.io", "b@x.io", "c@x.io"]) await submitForm(payload(formId, { email, agree: true }));

  const first = await fetchFormSubmissions(formId, 1, 2);
  const second = await fetchFormSubmissions(formId, 2, 2);

  expect(first).toMatchObject({ ok: true, total: 3 });
  if (!first.ok || !second.ok) throw new Error("denied");
  expect(first.submissions.map((entry) => entry.submittedBy)).toEqual(["c@x.io", "b@x.io"]);
  expect(second.submissions.map((entry) => entry.submittedBy)).toEqual(["a@x.io"]);
});

test("the list shows the name of the user who sent an entry", async () => {
  const formId = await formWith();
  signedIn = { userId: await seedUser("visitor"), userRole: "subscriber" };
  await submitForm(payload(formId));

  const listed = await fetchFormSubmissions(formId, 1, 20);

  expect(listed.ok && listed.submissions[0].userName).toBe("visitor");
});

const EMAIL_FIELDS = [
  { label: "Work", sendInSubmit: true, control: { type: "text", name: "work", required: false, inputType: "email", default: "" } },
  { label: "Home", sendInSubmit: true, control: { type: "text", name: "home", required: false, inputType: "email", default: "" } },
];

async function formWithFields(fields: unknown[], options: Record<string, unknown> = {}): Promise<number> {
  const created = await createFormAction("Mail");
  if (!created.ok) throw new Error(created.error);
  const saved = await saveFormAction({ id: created.form.id, title: "Mail", name: "mail", submitLabel: "Send", fields, options: { ...CONTACT, ...options } });
  if (!saved.ok) throw new Error(saved.error);
  return created.form.id;
}

async function firstSubmittedBy(formId: number, values: Record<string, unknown>): Promise<string | null> {
  await submitForm(payload(formId, values));
  const listed = await fetchFormSubmissions(formId, 1, 20);
  if (!listed.ok) throw new Error(listed.error);
  return listed.submissions[0].submittedBy;
}

test("submitted by is the value of the confirmation field", async () => {
  const formId = await formWithFields(EMAIL_FIELDS, { sendConfirmation: true, confirmationField: "home" });

  expect(await firstSubmittedBy(formId, { work: "w@x.io", home: "h@x.io" })).toBe("h@x.io");
});

test("submitted by is the value of the first email field when no confirmation field is set", async () => {
  const formId = await formWithFields(EMAIL_FIELDS);

  expect(await firstSubmittedBy(formId, { work: "w@x.io", home: "h@x.io" })).toBe("w@x.io");
});

test("submitted by is null when the form has no email value", async () => {
  const formId = await formWithFields(EMAIL_FIELDS);

  expect(await firstSubmittedBy(formId, { work: "", home: "h@x.io" })).toBeNull();
});

test("submitted by is never the signed-in user", async () => {
  const formId = await formWithFields([{ label: "Note", sendInSubmit: true, control: { type: "text", name: "note", required: false, default: "" } }]);
  signedIn = { userId: await seedUser("visitor"), userRole: "subscriber" };

  expect(await firstSubmittedBy(formId, { note: "hi" })).toBeNull();
});

test("a delete removes one entry", async () => {
  const formId = await formWith();
  await submitForm(payload(formId, { email: "a@x.io", agree: true }));
  await submitForm(payload(formId, { email: "b@x.io", agree: true }));
  const [first] = await rawTestSql`select id from form_submissions order by id limit 1`;

  await deleteFormSubmissionAction(first.id);

  expect(await storedValues()).toEqual([{ email: "b@x.io" }]);
});

test("a form delete also deletes its entries", async () => {
  const formId = await formWith();
  await submitForm(payload(formId));

  await deleteFormAction(formId);

  expect(await storedValues()).toEqual([]);
});

test("the list and the delete reject a user without manage_forms", async () => {
  const formId = await formWith();
  await submitForm(payload(formId));
  allowed = false;

  expect(await fetchFormSubmissions(formId, 1, 20)).toEqual({ ok: false, error: "Not allowed." });
  expect(await deleteFormSubmissionAction(1)).toEqual({ ok: false, error: "Not allowed." });
  expect(await storedValues()).toHaveLength(1);
});

async function onlySubmission(formId: number) {
  const listed = await fetchFormSubmissions(formId, 1, 20);
  if (!listed.ok) throw new Error(listed.error);
  return listed.submissions[0];
}

async function submittedId(): Promise<{ formId: number; id: number }> {
  const formId = await formWith();
  await submitForm(payload(formId));
  const [stored] = await rawTestSql`select id from form_submissions`;
  return { formId, id: stored.id };
}

async function actAs(userId: string) {
  signedIn = { userId: await seedUser(userId), userRole: "administrator" };
}

test("a new submission is unread", async () => {
  const { formId } = await submittedId();

  expect(await onlySubmission(formId)).toMatchObject({ readByDate: null, readByName: null });
});

test("an acknowledge records the reader and the time", async () => {
  const { formId, id } = await submittedId();
  await actAs("admin");
  const before = Date.now();

  const result = await acknowledgeFormSubmissionAction(id);

  const submission = await onlySubmission(formId);
  expect(submission.readByName).toBe("admin");
  expect(submission.readByDate!.getTime()).toBeGreaterThanOrEqual(before - 1000);
  expect(result).toEqual({ ok: true, readByName: "admin", readByDate: submission.readByDate });
});

test("a second acknowledge keeps the first reader and time", async () => {
  const { formId, id } = await submittedId();
  await actAs("first");
  await acknowledgeFormSubmissionAction(id);
  const firstDate = (await onlySubmission(formId)).readByDate;

  await actAs("second");
  expect(await acknowledgeFormSubmissionAction(id)).toEqual({ ok: true, readByName: "first", readByDate: firstDate });

  expect(await onlySubmission(formId)).toMatchObject({ readByName: "first", readByDate: firstDate });
});

test("an acknowledge rejects a user without manage_forms", async () => {
  const { formId, id } = await submittedId();
  await actAs("admin");
  allowed = false;

  expect(await acknowledgeFormSubmissionAction(id)).toEqual({ ok: false, error: "Not allowed." });

  allowed = true;
  expect((await onlySubmission(formId)).readByDate).toBeNull();
});

test("an acknowledge of a deleted submission returns an error", async () => {
  await actAs("admin");

  expect(await acknowledgeFormSubmissionAction(999)).toEqual({ ok: false, error: "This submission no longer exists." });
});

test("a submission stays read when the account of its reader is deleted", async () => {
  const { formId, id } = await submittedId();
  await actAs("gone");
  await acknowledgeFormSubmissionAction(id);

  await rawTestSql`delete from "user" where id = 'gone'`;

  const submission = await onlySubmission(formId);
  expect(submission.readByName).toBeNull();
  expect(submission.readByDate).toBeInstanceOf(Date);
});

async function readers(formId: number): Promise<(string | null)[]> {
  const listed = await fetchFormSubmissions(formId, 1, 20);
  if (!listed.ok) throw new Error(listed.error);
  return listed.submissions.map((submission) => submission.readByName);
}

async function threeSubmissions(): Promise<{ formId: number; ids: number[] }> {
  const formId = await formWith();
  for (const email of ["a@x.io", "b@x.io", "c@x.io"]) await submitForm(payload(formId, { email, agree: true }));
  const rows = await rawTestSql`select id from form_submissions order by id`;
  return { formId, ids: rows.map((row) => row.id) };
}

test("a bulk acknowledge records the reader on each listed submission only", async () => {
  const { formId, ids } = await threeSubmissions();
  await actAs("admin");

  expect(await acknowledgeFormSubmissionsAction([ids[0], ids[2]])).toEqual({ ok: true });

  // Newest first.
  expect(await readers(formId)).toEqual(["admin", null, "admin"]);
});

test("a bulk acknowledge keeps the first reader of a submission that is already read", async () => {
  const { formId, ids } = await threeSubmissions();
  await actAs("first");
  await acknowledgeFormSubmissionAction(ids[0]);

  await actAs("second");
  expect(await acknowledgeFormSubmissionsAction(ids)).toEqual({ ok: true });

  expect(await readers(formId)).toEqual(["second", "second", "first"]);
});

test("a bulk acknowledge rejects a user without manage_forms", async () => {
  const { formId, ids } = await threeSubmissions();
  await actAs("admin");
  allowed = false;

  expect(await acknowledgeFormSubmissionsAction(ids)).toEqual({ ok: false, error: "Not allowed." });

  allowed = true;
  expect(await readers(formId)).toEqual([null, null, null]);
});

test("a datetime value is stored as the UTC instant of the local time in the zone of the payload", async () => {
  const created = await createFormAction("Webinar");
  if (!created.ok) throw new Error(created.error);
  const saved = await saveFormAction({
    id: created.form.id,
    title: "Webinar",
    name: "webinar",
    submitLabel: "Send",
    fields: [{ label: "Start", sendInSubmit: true, control: { type: "datetime", name: "start", required: true } }],
    options: CONTACT,
  });
  if (!saved.ok) throw new Error(saved.error);

  const refused = await submitForm(payload(created.form.id, { start: "2026-11-26T15:00" }));
  const sent = await submitForm({ ...payload(created.form.id, { start: "2026-11-26T15:00" }), timeZone: "Europe/Berlin" });

  expect(refused).toEqual({ ok: false, fieldErrors: { start: "The time zone of your browser is not known." } });
  expect(sent).toEqual({ ok: true });
  expect(await storedValues()).toEqual([{ start: "2026-11-26T14:00:00.000Z" }]);
});
