import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { testAddon } from "../helpers/testAddon";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

const upsertMailTemplate = vi.fn();
const deleteMailTemplate = vi.fn();
const recordMailTemplateInvalidation = vi.fn();

vi.mock("NextPress/db/queries/mailTemplates", () => ({
  findMailTemplate: async () => undefined,
  upsertMailTemplate: (entry: unknown) => upsertMailTemplate(entry),
  deleteMailTemplate: (name: string) => deleteMailTemplate(name),
}));
vi.mock("NextPress/db/client", () => ({
  db: { transaction: (run: (tx: object) => unknown) => run({}) },
}));
vi.mock("NextPress/mail/mailInvalidationNotify", () => ({
  recordMailTemplateInvalidation: (_tx: object, names: string[]) => recordMailTemplateInvalidation(names),
}));

const { saveMailTemplateEdit, resetMailTemplateEdit } = await import(
  "NextPress/mail/mailTemplateEdits"
);
const { getMailTemplate, purgeMailTemplates } = await import("NextPress/mail/mailCache");

const NAME = "test:hello";

const EDIT = {
  label: "Hello",
  description: "Says hello",
  subject: "Hi {{name}}",
  html: "<p>{{name}}</p>",
  text: "",
};

beforeEach(() => {
  nextpressRegistries.mail.register(testAddon("test", { mailTemplates: [
    {
      name: NAME,
      label: "Hello",
      description: "Says hello",
      mailFields: ["name"],
      defaultSubject: "Default {{name}}",
      defaultContent: { html: "<i>{{name}}</i>", text: "" },
    },
  ] }, { dir: "." }));
  upsertMailTemplate.mockImplementation(async (template) => template);
});

afterEach(() => {
  nextpressRegistries.mail.unregisterAddon("plugin:test");
  purgeMailTemplates([NAME]);
  vi.clearAllMocks();
});

test("save writes the record, updates the cache and records the event", async () => {
  const result = await saveMailTemplateEdit(NAME, EDIT);

  expect(result).toMatchObject({ ok: true, template: { subject: "Hi {{name}}", edited: true } });
  expect(upsertMailTemplate).toHaveBeenCalledWith({
    name: NAME,
    label: "Hello",
    description: "Says hello",
    subject: "Hi {{name}}",
    htmlContent: "<p>{{name}}</p>",
    textContent: "",
  });
  expect((await getMailTemplate(NAME))?.subject).toBe("Hi {{name}}");
  expect(recordMailTemplateInvalidation).toHaveBeenCalledWith([NAME]);
});

test("a token that is not a field of the mail is refused before any write", async () => {
  const result = await saveMailTemplateEdit(NAME, { ...EDIT, text: "{{nmae}}" });

  expect(result).toEqual({ ok: false, error: "Not a field of this mail: {{nmae}}" });
  expect(upsertMailTemplate).not.toHaveBeenCalled();
});

test("an empty subject is refused", async () => {
  const result = await saveMailTemplateEdit(NAME, { ...EDIT, subject: " " });

  expect(result).toEqual({ ok: false, error: "Subject is required." });
});

test("an unknown mail is refused", async () => {
  expect(await saveMailTemplateEdit("nope:mail", EDIT)).toEqual({
    ok: false,
    error: 'Unknown mail "nope:mail".',
  });
});

test("reset deletes the record and serves the defaults again", async () => {
  await saveMailTemplateEdit(NAME, EDIT);

  const result = await resetMailTemplateEdit(NAME);

  expect(deleteMailTemplate).toHaveBeenCalledWith(NAME);
  expect(result).toMatchObject({ ok: true, template: { subject: "Default {{name}}", edited: false } });
  expect((await getMailTemplate(NAME))?.edited).toBe(false);
});
