import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));

vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageForms: async () => true,
}));
vi.mock("NextPress/authentication/currentUser", () => ({ currentUser: async () => undefined }));

const { saveFormAction, createFormAction } = await import("../../app/cpanel/(panel)/forms/actions");
const { prepareForm, submitForm } = await import("NextPress/forms/actions");
const { DEFAULT_FORM_OPTIONS } = await import("NextPress/forms/shared/formOptions");
const { purgeAllForms } = await import("NextPress/forms/server/formCache");

let visitor = 0;

beforeEach(async () => {
  await truncateAll();
  purgeAllForms();
  // Each test is a new visitor, so the shared counts of one test do not reach the next.
  visitor += 1;
  globalThis.testClientIp = `203.0.113.${visitor}`;
  vi.stubEnv("TURNSTILE_SITE_KEY", "");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  globalThis.testClientIp = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(closeTestDb);

const FIELDS = [
  { label: "Email", sendInSubmit: true, control: { type: "text", name: "email", required: true, inputType: "email", default: "" } },
];

const FILE_FIELDS = [
  ...FIELDS,
  {
    label: "CV",
    sendInSubmit: true,
    control: { type: "fileupload", name: "cv", fileTypes: ["application/pdf"], maxFileSize: 2 * 1024 * 1024, uploadValidTime: 3600, multiple: false },
  },
];

const PDF = { name: "cv.pdf", type: "application/pdf", size: 1000 };

async function formWith(options: Record<string, unknown> = {}, name = "contact", fields: unknown[] = FIELDS): Promise<number> {
  const created = await createFormAction(name);
  if (!created.ok) throw new Error(created.error);

  const { id } = created.form;
  const saved = await saveFormAction({
    id,
    title: name,
    name,
    submitLabel: "Send",
    fields,
    options: { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com", botDetection: false, ...options },
  } as never);
  if (!saved.ok) throw new Error(saved.error);
  return id;
}

function payload(formId: number, extra: Record<string, unknown> = {}) {
  return { formId, values: { email: "ana@example.com" }, honeypot: "", ...extra };
}

function preparePayload(formId: number) {
  return { formId, values: { email: "ana@example.com", cv: [PDF] }, honeypot: "" };
}

async function storedCount(): Promise<number> {
  const rows = await rawTestSql`select count(*)::int as count from form_submissions`;
  return rows[0].count;
}

async function sendTimes(formId: number, times: number, extra: Record<string, unknown> = {}) {
  for (let sent = 0; sent < times; sent++) await submitForm(payload(formId, extra));
}

const BLOCKED = { ok: false, error: expect.stringMatching(/^Too many submissions\. Try again in \d+ minutes?\.$/) };

test("a form without a stored limit stops the 6th send of a visitor", async () => {
  const id = await formWith();
  await rawTestSql`update forms set options = options - 'rateLimit' where id = ${id}`;
  purgeAllForms();

  for (let sent = 0; sent < 5; sent++) expect(await submitForm(payload(id))).toEqual({ ok: true });

  expect(await submitForm(payload(id))).toEqual(BLOCKED);
  expect(await storedCount()).toBe(5);
});

test("a saved limit of 2 stops the 3rd send", async () => {
  const id = await formWith({ rateLimit: { enabled: true, count: 2, minutes: 1 } });

  await sendTimes(id, 2);

  expect(await submitForm(payload(id))).toEqual(BLOCKED);
  expect(await storedCount()).toBe(2);
});

test("another visitor is not blocked", async () => {
  const id = await formWith({ rateLimit: { enabled: true, count: 1, minutes: 1 } });
  await sendTimes(id, 1);

  globalThis.testClientIp = "198.51.100.9";

  expect(await submitForm(payload(id))).toEqual({ ok: true });
});

test("another form is not blocked", async () => {
  const first = await formWith({ rateLimit: { enabled: true, count: 1, minutes: 1 } });
  const second = await formWith({ rateLimit: { enabled: true, count: 1, minutes: 1 } }, "other");
  await sendTimes(first, 1);

  expect(await submitForm(payload(second))).toEqual({ ok: true });
});

test("a send with field errors counts", async () => {
  const id = await formWith({ rateLimit: { enabled: true, count: 2, minutes: 1 } });
  const invalid = { formId: id, values: { email: "no" }, honeypot: "" };

  await submitForm(invalid);
  await submitForm(invalid);

  expect(await submitForm(payload(id))).toEqual(BLOCKED);
});

test("a filled honeypot does not count", async () => {
  const id = await formWith({ rateLimit: { enabled: true, count: 1, minutes: 1 } });
  await sendTimes(id, 10, { honeypot: "bot" });

  expect(await submitForm(payload(id))).toEqual({ ok: true });
});

test("a form with the limit off is never blocked", async () => {
  const id = await formWith({ rateLimit: { enabled: false, count: 1, minutes: 1 } });

  await sendTimes(id, 4);

  expect(await storedCount()).toBe(4);
});

test("the prepare of a form with file fields counts on its own key", async () => {
  const id = await formWith({ rateLimit: { enabled: true, count: 2, minutes: 1 } }, "jobs", FILE_FIELDS);

  expect((await prepareForm(preparePayload(id))).ok).toBe(true);
  expect((await prepareForm(preparePayload(id))).ok).toBe(true);
  expect(await prepareForm(preparePayload(id))).toEqual(BLOCKED);

  expect(await submitForm(payload(id, { values: { email: "ana@example.com", cv: [] } }))).not.toEqual(BLOCKED);
});

test("the prepare of a form with the limit off is never blocked", async () => {
  const id = await formWith({ rateLimit: { enabled: false, count: 1, minutes: 1 } }, "jobs", FILE_FIELDS);

  for (let prepared = 0; prepared < 3; prepared++) expect((await prepareForm(preparePayload(id))).ok).toBe(true);
});

test("the saved limit is stored with the form", async () => {
  const id = await formWith({ rateLimit: { enabled: false, count: 7, minutes: 3 } });

  const rows = await rawTestSql`select options->'rateLimit' as rate_limit from forms where id = ${id}`;

  expect(rows[0].rate_limit).toEqual({ enabled: false, count: 7, minutes: 3 });
});

test("a send does not use up the prepare limit", async () => {
  const id = await formWith({ rateLimit: { enabled: true, count: 1, minutes: 1 } }, "jobs", FILE_FIELDS);
  await sendTimes(id, 1);

  expect((await prepareForm(preparePayload(id))).ok).toBe(true);
});

// saveFormAction

async function saveWithRateLimit(rateLimit: unknown) {
  const created = await createFormAction("Contact");
  if (!created.ok) throw new Error(created.error);

  return saveFormAction({
    id: created.form.id,
    title: "Contact",
    name: "contact",
    submitLabel: "Send",
    fields: FIELDS,
    options: { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com", rateLimit },
  } as never);
}

test.each([
  ["a count of 0", { enabled: true, count: 0, minutes: 10 }],
  ["a fraction as the count", { enabled: true, count: 1.5, minutes: 10 }],
  ["minutes of 0", { enabled: true, count: 5, minutes: 0 }],
  ["a fraction as the minutes", { enabled: true, count: 5, minutes: 2.5 }],
  ["a count as text", { enabled: true, count: "5", minutes: 10 }],
  ["an enabled flag as text", { enabled: "yes", count: 5, minutes: 10 }],
  ["a missing count", { enabled: true, minutes: 10 }],
  ["a value that is not an object", true],
  ["an unknown property", { enabled: true, count: 5, minutes: 10, burst: 3 }],
])("a save with %s is refused", async (_name, rateLimit) => {
  const saved = await saveWithRateLimit(rateLimit);

  expect(saved.ok).toBe(false);
});

test("a save with a good limit is accepted", async () => {
  expect((await saveWithRateLimit({ enabled: true, count: 5, minutes: 10 })).ok).toBe(true);
});

test("a save with no limit is accepted", async () => {
  expect((await saveWithRateLimit(undefined)).ok).toBe(true);
});
