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

const fetchMock = vi.fn<typeof fetch>();

beforeEach(async () => {
  await truncateAll();
  purgeAllForms();
  vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(closeTestDb);

const FIELDS = [
  { label: "Email", sendInSubmit: true, control: { type: "text", name: "email", required: true, inputType: "email", default: "" } },
];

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
    options: { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com", ...options },
  });
  if (!saved.ok) throw new Error(saved.error);
  return id;
}

function payload(formId: number, extra: Record<string, unknown> = {}) {
  return { formId, values: { email: "ana@example.com" }, honeypot: "", ...extra };
}

async function storedCount(): Promise<number> {
  const rows = await rawTestSql`select count(*)::int as count from form_submissions`;
  return rows[0].count;
}

function cloudflareSays(success: boolean) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ success }), { status: 200 }));
}

test("a valid token stores the submission", async () => {
  cloudflareSays(true);
  const id = await formWith();

  expect(await submitForm(payload(id, { botToken: "good" }))).toEqual({ ok: true });

  expect(await storedCount()).toBe(1);
});

test("a missing token fails and stores nothing", async () => {
  const id = await formWith();

  const result = await submitForm(payload(id));

  expect(result).toEqual({ ok: false, error: "The bot check failed. Try again." });
  expect(await storedCount()).toBe(0);
});

test("a refused token fails and stores nothing", async () => {
  cloudflareSays(false);
  const id = await formWith();

  const result = await submitForm(payload(id, { botToken: "bad" }));

  expect(result.ok).toBe(false);
  expect(await storedCount()).toBe(0);
});

test("a form saved without the option counts as on", async () => {
  const id = await formWith();
  await rawTestSql`update forms set options = options - 'botDetection' where id = ${id}`;
  purgeAllForms();

  const result = await submitForm(payload(id));

  expect(result.ok).toBe(false);
  expect(await storedCount()).toBe(0);
});

test("a form with the option off makes no verify call", async () => {
  const id = await formWith({ botDetection: false });

  expect(await submitForm(payload(id))).toEqual({ ok: true });

  expect(fetchMock).not.toHaveBeenCalled();
  expect(await storedCount()).toBe(1);
});

test("without keys the submission is stored with no verify call", async () => {
  vi.stubEnv("TURNSTILE_SITE_KEY", "");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  const id = await formWith();

  expect(await submitForm(payload(id))).toEqual({ ok: true });

  expect(fetchMock).not.toHaveBeenCalled();
});

test("when Cloudflare cannot be reached the submission is stored", async () => {
  fetchMock.mockRejectedValue(new Error("offline"));
  const id = await formWith();

  expect(await submitForm(payload(id, { botToken: "t" }))).toEqual({ ok: true });

  expect(await storedCount()).toBe(1);
});

// Prepare

const FILE_FIELDS = [
  ...FIELDS,
  {
    label: "CV",
    sendInSubmit: true,
    control: { type: "fileupload", name: "cv", fileTypes: ["application/pdf"], maxFileSize: 2 * 1024 * 1024, uploadValidTime: 3600, multiple: false },
  },
];

const PDF = { name: "cv.pdf", type: "application/pdf", size: 1000 };

async function fileFormWith(options: Record<string, unknown> = {}): Promise<number> {
  const created = await createFormAction("Jobs");
  if (!created.ok) throw new Error(created.error);

  const { id } = created.form;
  const saved = await saveFormAction({
    id,
    title: "Jobs",
    name: "jobs",
    submitLabel: "Send",
    fields: FILE_FIELDS,
    options: { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com", ...options },
  });
  if (!saved.ok) throw new Error(saved.error);
  return id;
}

function preparePayload(formId: number, extra: Record<string, unknown> = {}) {
  return { formId, values: { email: "ana@example.com", cv: [PDF] }, honeypot: "", ...extra };
}

test("a prepare with a valid token returns the tickets", async () => {
  cloudflareSays(true);
  const id = await fileFormWith();

  const prepared = await prepareForm(preparePayload(id, { botToken: "good" }));

  expect(prepared.ok).toBe(true);
});

test("a prepare without a token fails and returns no tickets", async () => {
  const id = await fileFormWith();

  const prepared = await prepareForm(preparePayload(id));

  expect(prepared).toEqual({ ok: false, error: "The bot check failed. Try again." });
});

test("a prepare of a form with the option off makes no verify call", async () => {
  const id = await fileFormWith({ botDetection: false });

  const prepared = await prepareForm(preparePayload(id));

  expect(prepared.ok).toBe(true);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a prepare returns the tickets when Cloudflare cannot be reached", async () => {
  fetchMock.mockRejectedValue(new Error("offline"));
  const id = await fileFormWith();

  const prepared = await prepareForm(preparePayload(id, { botToken: "t" }));

  expect(prepared.ok).toBe(true);
});

test("a filled honeypot still gets the fake success with no verify call", async () => {
  const id = await formWith();

  expect(await submitForm(payload(id, { honeypot: "bot" }))).toEqual({ ok: true });

  expect(fetchMock).not.toHaveBeenCalled();
  expect(await storedCount()).toBe(0);
});
