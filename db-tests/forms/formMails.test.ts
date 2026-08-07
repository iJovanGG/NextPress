import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("NextPress/guards/sectionGuards", () => ({ canCurrentUserManageForms: async () => true }));

const { saveFormAction, deleteFormAction } = await import("../../app/cpanel/(panel)/forms/actions");
const { applyFormInvalidationPayload } = await import("NextPress/forms/server/formChanges");
const { purgeAllForms } = await import("NextPress/forms/server/formCache");
const { DEFAULT_FORM_OPTIONS } = await import("NextPress/forms/shared/formOptions");
const { loadFormMails, resyncFormMails } = await import("NextPress/forms/server/formMailTemplates");
const { getMailTemplate, clearMailTemplates } = await import("NextPress/mail/mailCache");
const { upsertMailTemplate, findMailTemplate } = await import("NextPress/db/queries/mailTemplates");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");

beforeEach(async () => {
  await truncateAll();
  purgeAllForms();
  clearMailTemplates();
});

afterEach(() => {
  nextpressRegistries.mail.unregisterAddon("forms");
});

afterAll(closeTestDb);

const NAME_FIELD = {
  label: "Name",
  sendInSubmit: true,
  control: { type: "text", name: "name", default: "" },
} as const;

const EMAIL_FIELD = {
  label: "Email",
  sendInSubmit: true,
  control: { type: "text", name: "email", default: "", inputType: "email" },
} as const;

const NOTIFY = { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com" };
const CONFIRM = { ...DEFAULT_FORM_OPTIONS, sendConfirmation: true, confirmationField: "email" };

const FORM = {
  title: "Contact us",
  name: "contact",
  submitLabel: "Send",
  fields: [NAME_FIELD, EMAIL_FIELD],
  options: NOTIFY,
};

async function save(overrides: Record<string, unknown> = {}): Promise<number> {
  const result = await saveFormAction({ ...FORM, ...overrides });
  if (!result.ok) throw new Error(result.error);
  return result.form.id;
}

const { notifyMailName: notifyName, confirmationMailName: confirmationName } = await import(
  "NextPress/forms/shared/formMailNames"
);

test("a send-to address gives the form a notify template only", async () => {
  const id = await save();

  const notify = await getMailTemplate(notifyName(id));
  expect(notify?.label).toBe("Contact us: notify");
  expect(notify?.owner).toBe("forms");
  expect(notify?.mailFields).toEqual(["name", "email", "fields", "formTitle"]);
  expect(notify?.subject).toBe("New message: {{formTitle}}");
  expect(notify?.content.html).toContain('<div style="white-space: pre-line">{{fields}}</div>');
  expect(await getMailTemplate(confirmationName(id))).toBeUndefined();
});

test("the confirmation toggle gives the form a confirmation template only", async () => {
  const id = await save({ options: CONFIRM });

  const confirmation = await getMailTemplate(confirmationName(id));
  expect(confirmation?.label).toBe("Contact us: confirmation");
  expect(confirmation?.subject).toBe("We received your message");
  expect(await getMailTemplate(notifyName(id))).toBeUndefined();
});

test("both options give both templates", async () => {
  const id = await save({ options: { ...CONFIRM, sendTo: "office@example.com" } });

  expect(await getMailTemplate(notifyName(id))).toBeDefined();
  expect(await getMailTemplate(confirmationName(id))).toBeDefined();
});

test("a custom form has no templates", async () => {
  const options = { ...NOTIFY, type: "custom", targetUrl: "/api/x" };
  const id = await save({ options });

  expect(await getMailTemplate(notifyName(id))).toBeUndefined();
});

test("a save rejects a field name with . or -", async () => {
  for (const name of ["first.name", "first-name"]) {
    const result = await saveFormAction({ ...FORM, fields: [{ ...NAME_FIELD, control: { ...NAME_FIELD.control, name } }] });
    expect(result.ok).toBe(false);
  }
});

test("a stored field name with - that predates the rule is not a mail field", async () => {
  const id = await save();
  await rawTestSql`update forms set fields = jsonb_set(fields, '{0,control,name}', '"first-name"') where id = ${id}`;

  await loadFormMails();

  expect((await getMailTemplate(notifyName(id)))?.mailFields).toEqual(["email", "fields", "formTitle"]);
});

test("a cleared send-to removes the template and a later save brings it back", async () => {
  const id = await save();
  await save({ id, options: DEFAULT_FORM_OPTIONS });
  expect(await getMailTemplate(notifyName(id))).toBeUndefined();

  await save({ id });
  expect(await getMailTemplate(notifyName(id))).toBeDefined();
});

test("a change to a custom form removes both templates", async () => {
  const id = await save({ options: { ...CONFIRM, sendTo: "office@example.com" } });

  await save({ id, options: { ...CONFIRM, sendTo: "office@example.com", type: "custom", targetUrl: "/api/x" } });

  expect(await getMailTemplate(notifyName(id))).toBeUndefined();
  expect(await getMailTemplate(confirmationName(id))).toBeUndefined();
});

test("a toggle that goes off removes the confirmation template only", async () => {
  const id = await save({ options: { ...CONFIRM, sendTo: "office@example.com" } });

  await save({ id, options: NOTIFY });

  expect(await getMailTemplate(confirmationName(id))).toBeUndefined();
  expect(await getMailTemplate(notifyName(id))).toBeDefined();
});

test("an edited copy stays while sending is off and applies when it is on again", async () => {
  const id = await save();
  await upsertMailTemplate({
    name: notifyName(id),
    label: "Mine",
    description: "",
    subject: "Edited {{name}}",
    htmlContent: "<p>{{name}}</p>",
    textContent: "",
  });
  clearMailTemplates();

  await save({ id, options: DEFAULT_FORM_OPTIONS });
  expect(await getMailTemplate(notifyName(id))).toBeUndefined();

  await save({ id });
  const back = await getMailTemplate(notifyName(id));
  expect(back?.edited).toBe(true);
  expect(back?.subject).toBe("Edited {{name}}");
});

test("a rename keeps the template names", async () => {
  const id = await save();
  await save({ id, name: "contact-renamed", title: "Renamed" });

  const notify = await getMailTemplate(notifyName(id));
  expect(notify?.label).toBe("Renamed: notify");
});

test("a field that removes a token keeps the template valid", async () => {
  const id = await save();
  await save({ id, fields: [EMAIL_FIELD] });

  expect((await getMailTemplate(notifyName(id)))?.mailFields).toEqual(["email", "fields", "formTitle"]);
});

test("a field named like a fixed token is rejected", async () => {
  for (const name of ["fields", "formTitle"]) {
    const result = await saveFormAction({ ...FORM, fields: [{ ...NAME_FIELD, control: { ...NAME_FIELD.control, name } }] });
    expect(result.ok).toBe(false);
  }
});

test("the startup load registers the templates of the stored forms", async () => {
  const id = await save();
  nextpressRegistries.mail.unregisterAddon("forms");
  clearMailTemplates();
  expect(await getMailTemplate(notifyName(id))).toBeUndefined();

  await loadFormMails();

  expect(await getMailTemplate(notifyName(id))).toBeDefined();
});

const EDITED = {
  label: "Mine",
  description: "",
  subject: "Edited",
  htmlContent: "<p>x</p>",
  textContent: "",
};

test("a form delete removes its templates and their edited copies", async () => {
  const id = await save({ options: { ...CONFIRM, sendTo: "office@example.com" } });
  await upsertMailTemplate({ name: notifyName(id), ...EDITED });
  await upsertMailTemplate({ name: confirmationName(id), ...EDITED });
  await upsertMailTemplate({ name: "form:999:notify", ...EDITED });

  await deleteFormAction(id);

  expect(await getMailTemplate(notifyName(id))).toBeUndefined();
  expect(await getMailTemplate(confirmationName(id))).toBeUndefined();
  expect(await findMailTemplate(notifyName(id))).toBeUndefined();
  expect(await findMailTemplate(confirmationName(id))).toBeUndefined();
  expect(await findMailTemplate("form:999:notify")).toBeDefined();
});

test("the event from another instance replaces the templates of the given forms", async () => {
  const id = await save();
  await rawTestSql`update forms set options = jsonb_set(options, '{sendTo}', '""') where id = ${id}`;

  await applyFormInvalidationPayload([id]);

  expect(await getMailTemplate(notifyName(id))).toBeUndefined();
});

test("the event from another instance removes the templates of a deleted form", async () => {
  const id = await save();
  await rawTestSql`delete from forms where id = ${id}`;

  await applyFormInvalidationPayload([id]);

  expect(await getMailTemplate(notifyName(id))).toBeUndefined();
});

test("a resync drops the templates of a form that is gone and keeps the others", async () => {
  const gone = await save();
  const kept = await save({ name: "other" });
  await rawTestSql`delete from forms where id = ${gone}`;

  await resyncFormMails();

  expect(await getMailTemplate(notifyName(gone))).toBeUndefined();
  expect(await getMailTemplate(notifyName(kept))).toBeDefined();
});

test("a failed startup load logs and does not throw", async () => {
  const warn = vi.spyOn(console, "error").mockImplementation(() => {});
  const { testDb } = await import("../client");
  vi.spyOn(testDb, "select").mockImplementation(() => {
    throw new Error("db down");
  });

  await expect(loadFormMails()).resolves.toBeUndefined();
  expect(warn).toHaveBeenCalled();

  vi.restoreAllMocks();
});
