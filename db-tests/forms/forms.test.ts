import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, storeOldStoreSubmissionOff, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

let allowed = true;
vi.mock("NextPress/guards/sectionGuards", () => ({
  canCurrentUserManageForms: async () => allowed,
}));

const { saveFormAction, createFormAction, deleteFormAction } = await import("../../app/cpanel/(panel)/forms/actions");
const { findForm, findFormByName, listForms } = await import("NextPress/db/queries/forms");
const { DEFAULT_FORM_OPTIONS } = await import("NextPress/forms/shared/formOptions");
const { loadForm, purgeAllForms } = await import("NextPress/forms/server/formCache");

beforeEach(async () => {
  allowed = true;
  await truncateAll();
  purgeAllForms();
});

afterAll(closeTestDb);

const FIELD = {
  label: "Your email",
  description: [
    "Read the ",
    { tag: "a", attrs: { href: "/privacy", class: "np-align-left" }, children: ["privacy policy"] },
  ],
  sendInSubmit: false,
  control: {
    type: "text",
    name: "your_email",
    required: true,
    placeholder: "you@example.com",
    default: "a@b.c",
    inputType: "email",
  },
};

const CONTACT_OPTIONS = { ...DEFAULT_FORM_OPTIONS, sendTo: "office@example.com" };

// The name and options a builder save sends.
const SAVED = { name: "contact", options: CONTACT_OPTIONS };

const FORM = { title: "Contact", submitLabel: "Send", fields: [], ...SAVED };

async function savedId(input: Parameters<typeof saveFormAction>[0] = FORM): Promise<number> {
  const result = await saveFormAction(input);
  if (!result.ok) throw new Error(result.error);
  return result.form.id;
}

test("a save without an id creates a form that the list returns", async () => {
  const id = await savedId();

  const forms = await listForms();

  expect(forms.map((form) => form.id)).toEqual([id]);
  expect(forms[0]).toMatchObject({ title: "Contact", submitLabel: "Send", fields: [] });
});

test("a save with an id replaces the whole form", async () => {
  const id = await savedId();

  const result = await saveFormAction({ ...SAVED, id, title: "Support", submitLabel: "Go", fields: [FIELD] });

  expect(result.ok).toBe(true);
  expect(await findForm(id)).toMatchObject({ title: "Support", submitLabel: "Go", fields: [FIELD] });
  expect(await listForms()).toHaveLength(1);
});

test("a save trims the title", async () => {
  const id = await savedId({ ...FORM, title: "  Contact  " });

  expect((await findForm(id))?.title).toBe("Contact");
});

test("a save rejects an empty title and stores nothing", async () => {
  const result = await saveFormAction({ ...FORM, title: "   " });

  expect(result).toEqual({ ok: false, error: "The title is required." });
  expect(await listForms()).toEqual([]);
});

test("a save rejects an empty submit label and fields that are not a list", async () => {
  expect((await saveFormAction({ ...FORM, submitLabel: "" })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: "nope" })).ok).toBe(false);
  expect(await listForms()).toEqual([]);
});

test("a save of an id that does not exist fails", async () => {
  const result = await saveFormAction({ ...FORM, id: 9999 });

  expect(result).toEqual({ ok: false, error: "This form no longer exists." });
});

test("a delete removes only that form", async () => {
  const first = await savedId();
  const second = await savedId({ ...FORM, title: "Other", name: "other" });

  await deleteFormAction(first);

  expect((await listForms()).map((form) => form.id)).toEqual([second]);
});

test("both actions reject a user without manage_forms", async () => {
  const id = await savedId();
  allowed = false;

  expect(await saveFormAction({ ...FORM, id, title: "Hacked" })).toEqual({ ok: false, error: "Not allowed." });
  expect(await deleteFormAction(id)).toEqual({ ok: false, error: "Not allowed." });

  allowed = true;
  expect((await findForm(id))?.title).toBe("Contact");
});

test("a text field with a rich-text description survives the round trip", async () => {
  const id = await savedId({ ...FORM, fields: [FIELD] });

  expect((await findForm(id))?.fields).toEqual([FIELD]);
});

test("a save rejects an invalid or duplicate name and names the field", async () => {
  const second = { ...FIELD };

  const duplicate = await saveFormAction({ ...FORM, fields: [FIELD, second] });
  const spaced = await saveFormAction({ ...FORM, fields: [withControl({ name: "your email" })] });
  const digitFirst = await saveFormAction({ ...FORM, fields: [withControl({ name: "1st" })] });

  expect(duplicate).toMatchObject({ ok: false, error: expect.stringContaining('Field "your_email"') });
  expect(spaced).toMatchObject({ ok: false, error: expect.stringContaining('Field "your email"') });
  expect(digitFirst.ok).toBe(false);
  expect(await listForms()).toEqual([]);
});

test("a save accepts a field name with _", async () => {
  const result = await saveFormAction({ ...FORM, fields: [withControl({ name: "a_b2" })] });

  expect(result.ok).toBe(true);
});

test("a save rejects a description with a tag or a link that is not allowed", async () => {
  const script = { ...FIELD, description: [{ tag: "script", children: ["x"] }] };
  const link = { ...FIELD, description: [{ tag: "a", attrs: { href: "javascript:alert(1)" } }] };

  expect((await saveFormAction({ ...FORM, fields: [script] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [link] })).ok).toBe(false);
});

function withControl(control: Record<string, unknown>) {
  return { ...FIELD, control: { ...FIELD.control, ...control } };
}

test("a save rejects an unknown input type, an unknown property and a default that is not text", async () => {
  expect((await saveFormAction({ ...FORM, fields: [withControl({ inputType: "color" })] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [{ ...FIELD, evil: 1 }] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [withControl({ evil: 1 })] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [withControl({ default: 5 })] })).ok).toBe(false);
});

test("a save rejects a field with no control or a control of an unknown type", async () => {
  const { control: _removed, ...noControl } = FIELD;

  expect((await saveFormAction({ ...FORM, fields: [noControl] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [withControl({ type: "color" })] })).ok).toBe(false);
});

test("a save rejects a key, an id, a name or a required flag on the field itself", async () => {
  for (const extra of [{ key: "x" }, { id: "x" }, { name: "x" }, { required: true }]) {
    expect((await saveFormAction({ ...FORM, fields: [{ ...FIELD, ...extra }] })).ok).toBe(false);
  }
});

test("a save rejects a name or a required flag of the wrong type", async () => {
  expect((await saveFormAction({ ...FORM, fields: [withControl({ name: 5 })] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [withControl({ required: "yes" })] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [withControl({ required: false })] })).ok).toBe(true);
});

test("the widths of a field survive the round trip", async () => {
  const widths = { xlarge: 50, medium: 100, small: 20 };
  const id = await savedId({ ...FORM, fields: [{ ...FIELD, widths }] });

  expect((await findForm(id))?.fields[0].widths).toEqual(widths);
});

test("a save rejects a width that is not allowed and a container size that does not exist", async () => {
  const unknownWidth = await saveFormAction({ ...FORM, fields: [{ ...FIELD, widths: { xlarge: 60 } }] });
  const unknownSize = await saveFormAction({ ...FORM, fields: [{ ...FIELD, widths: { watch: 50 } }] });

  expect(unknownWidth.ok).toBe(false);
  expect(unknownSize.ok).toBe(false);
  expect(await listForms()).toEqual([]);
});

const OPTIONS = [
  { label: "Red", value: "red" },
  { label: "Blue", value: "blue" },
];

interface FieldIdentity {
  name?: string;
  sendInSubmit?: boolean;
}

function optionField(type: string, control: Record<string, unknown> = {}, { name = "color", sendInSubmit = true }: FieldIdentity = {}) {
  return { label: "Color", sendInSubmit, control: { type, name, options: OPTIONS, ...control } };
}

function plainField(type: string, control: Record<string, unknown> = {}, { name = "a", sendInSubmit = true }: FieldIdentity = {}) {
  return { label: "L", sendInSubmit, control: { type, name, ...control } };
}

test("each option control type and a boolean survive the round trip with options and defaults", async () => {
  const fields = [
    plainField("boolean", { default: true, required: true }, { name: "agree", sendInSubmit: false }),
    optionField("select", { default: "red" }, { name: "s" }),
    optionField("select", { multiple: true, default: ["red", "blue"] }, { name: "m" }),
    optionField("radio", { default: "blue" }, { name: "r" }),
    optionField("toggles", { default: ["blue"] }, { name: "t" }),
  ];
  const id = await savedId({ ...FORM, fields });

  expect((await findForm(id))?.fields).toEqual(fields);
});

test("a save rejects an option field with no options or no list", async () => {
  const none = await saveFormAction({ ...FORM, fields: [optionField("select", { options: [] })] });
  const missing = await saveFormAction({ ...FORM, fields: [optionField("radio", { options: undefined })] });

  expect(none).toMatchObject({ ok: false, error: expect.stringContaining('Field "color"') });
  expect(missing.ok).toBe(false);
});

test("a save rejects a duplicate option value, and an option with no label or value", async () => {
  const twice = [
    { label: "A", value: "a" },
    { label: "B", value: "a" },
  ];

  expect((await saveFormAction({ ...FORM, fields: [optionField("select", { options: twice })] })).ok).toBe(false);
  expect(
    (await saveFormAction({ ...FORM, fields: [optionField("select", { options: [{ label: "", value: "a" }] })] })).ok
  ).toBe(false);
  expect(
    (await saveFormAction({ ...FORM, fields: [optionField("select", { options: [{ label: "A" }] })] })).ok
  ).toBe(false);
  expect(await listForms()).toEqual([]);
});

test("a save rejects a default that is not one of the options", async () => {
  const saves = (control: Record<string, unknown>, type = "select") =>
    saveFormAction({ ...FORM, fields: [optionField(type, control)] });

  expect((await saves({ default: "green" })).ok).toBe(false);
  expect((await saves({ default: "green" }, "radio")).ok).toBe(false);
  expect((await saves({ default: ["red", "green"] }, "toggles")).ok).toBe(false);
  expect((await saves({ multiple: true, default: ["red", "red"] })).ok).toBe(false);
  expect((await saves({ default: ["red"] })).ok).toBe(false);
  expect((await saves({ multiple: "yes" })).ok).toBe(false);
});

test("a save rejects a boolean default that is not on or off", async () => {
  expect((await saveFormAction({ ...FORM, fields: [plainField("boolean", { default: "yes" })] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [plainField("boolean", { default: false })] })).ok).toBe(true);
});

test("a form with every control type survives the round trip", async () => {
  const fields = [
    plainField("text", { inputType: "url", default: "x" }, { name: "t" }),
    plainField("textarea", { rows: 6, default: "long" }, { name: "ta" }),
    plainField("number", { min: 1, max: 10, step: 0.5, default: 2.5 }, { name: "n" }),
    plainField("boolean", { default: true }, { name: "c" }),
    optionField("select", { default: "red" }, { name: "s" }),
    optionField("select", { multiple: true, default: ["red"] }, { name: "m" }),
    optionField("radio", { default: "blue" }, { name: "r" }),
    optionField("toggles", { default: ["blue"] }, { name: "tg" }),
    plainField("date", { min: "2026-01-01", max: "2026-12-31", default: "2026-06-15" }, { name: "d" }),
    plainField("time", { min: "08:00", max: "18:00", default: "12:30" }, { name: "tm" }),
    { control: { type: "hidden", name: "h", default: "campaign" } },
  ];
  const id = await savedId({ ...FORM, fields });

  expect((await findForm(id))?.fields).toEqual(fields);
});

test("a hidden field has only a control with a name and a default", async () => {
  const hidden = { control: { type: "hidden", name: "h" } };

  expect((await saveFormAction({ ...FORM, fields: [hidden] })).ok).toBe(true);
  expect((await saveFormAction({ ...FORM, fields: [{ ...hidden, label: "L" }] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [{ ...hidden, control: { ...hidden.control, required: false } }] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [{ ...hidden, widths: { xlarge: 50 } }] })).ok).toBe(false);
  expect(
    (await saveFormAction({ ...FORM, fields: [{ ...hidden, control: { type: "hidden", default: 5 } }] })).ok
  ).toBe(false);
});

test("a field that is not hidden needs a label and send in submit", async () => {
  const text = plainField("text");

  for (const key of ["label", "sendInSubmit"]) {
    const { [key]: _removed, ...without } = text as Record<string, unknown>;
    expect((await saveFormAction({ ...FORM, fields: [without] })).ok).toBe(false);
  }
});

test("a control rejects a property that only another control type has", async () => {
  expect((await saveFormAction({ ...FORM, fields: [plainField("text", { rows: 3 })] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [plainField("text", { options: [] })] })).ok).toBe(false);
  expect((await saveFormAction({ ...FORM, fields: [plainField("boolean", { placeholder: "x" })] })).ok).toBe(false);
});

test("a number control rejects a default outside its limits, a bad step and min above max", async () => {
  const saves = (control: Record<string, unknown>) => saveFormAction({ ...FORM, fields: [plainField("number", control)] });

  expect((await saves({ min: 1, max: 5, default: 9 })).ok).toBe(false);
  expect((await saves({ min: 1, max: 5, default: 0 })).ok).toBe(false);
  expect((await saves({ default: "5" })).ok).toBe(false);
  expect((await saves({ step: 0 })).ok).toBe(false);
  expect((await saves({ min: 5, max: 1 })).ok).toBe(false);
  expect((await saves({ min: "1" })).ok).toBe(false);
});

test("a textarea control rejects rows that are not a whole number from 1 to 50", async () => {
  const saves = (rows: number) => saveFormAction({ ...FORM, fields: [plainField("textarea", { rows })] });

  expect((await saves(0)).ok).toBe(false);
  expect((await saves(2.5)).ok).toBe(false);
  expect((await saves(51)).ok).toBe(false);
});

test("a date and a time control reject a bad limit, a bad default and a default out of range", async () => {
  const date = (control: Record<string, unknown>) =>
    saveFormAction({ ...FORM, fields: [plainField("date", { min: "2026-01-01", max: "2026-12-31", ...control })] });
  const time = (control: Record<string, unknown>) =>
    saveFormAction({ ...FORM, fields: [plainField("time", { min: "08:00", max: "18:00", ...control })] });

  expect((await date({ default: "2027-01-01" })).ok).toBe(false);
  expect((await date({ default: "tomorrow" })).ok).toBe(false);
  expect((await date({ min: "soon" })).ok).toBe(false);
  expect((await date({ min: "2026-12-31", max: "2026-01-01" })).ok).toBe(false);
  expect((await time({ default: "19:00" })).ok).toBe(false);
  expect((await time({ max: "25:00" })).ok).toBe(false);
});

// Form name and options

async function createdId(title: string): Promise<number> {
  const result = await createFormAction(title);
  if (!result.ok) throw new Error(result.error);
  return result.form.id;
}

test("a form created from the list gets a unique name from its title and the default options", async () => {
  const first = await createdId("  Contact Us! ");
  const second = await createdId("contact us");
  const third = await createdId("123");

  expect(await findForm(first)).toMatchObject({
    title: "Contact Us!",
    name: "contact_us",
    submitLabel: "Submit",
    fields: [],
    options: DEFAULT_FORM_OPTIONS,
  });
  expect((await findForm(second))?.name).toBe("contact_us_2");
  expect((await findForm(third))?.name).toBe("form");
});

test("a create rejects an empty title and a user without manage_forms", async () => {
  expect(await createFormAction("  ")).toEqual({ ok: false, error: "The title is required." });
  allowed = false;
  expect(await createFormAction("Contact")).toEqual({ ok: false, error: "Not allowed." });
  expect(await listForms()).toEqual([]);
});

test("the name and the options of a custom form survive the round trip", async () => {
  const id = await savedId();
  const options = {
    ...CONTACT_OPTIONS,
    type: "custom",
    targetUrl: "/api/contact",
    successText: ["Thanks, ", { tag: "a", attrs: { href: "/home" }, children: ["go home"] }],
    sendAgain: true,
    sendAgainLabel: "Once more",
  };

  const result = await saveFormAction({ ...FORM, id, name: "support.form", options });

  expect(result.ok).toBe(true);
  expect(await findForm(id)).toMatchObject({ name: "support.form", options });
});

test("a save rejects a missing name, a name that breaks the name rule and a name of another form", async () => {
  const id = await savedId();
  await savedId({ ...FORM, title: "Other", name: "other" });
  const saves = (name: unknown) => saveFormAction({ ...FORM, id, name });

  expect(await saves("")).toEqual({ ok: false, error: "The name is required." });
  expect((await saves("1st")).ok).toBe(false);
  expect((await saves("my form")).ok).toBe(false);
  expect(await saves("other")).toEqual({ ok: false, error: "Another form uses this name." });
  expect((await saves("contact")).ok).toBe(true);
  expect((await saves("  contact  ")).ok).toBe(true);
  expect((await findForm(id))?.name).toBe("contact");
});

test("a contact form saves without send to, but only with valid addresses in it", async () => {
  const id = await savedId();
  const saves = (sendTo: string) => saveFormAction({ ...FORM, id, options: { ...CONTACT_OPTIONS, sendTo } });

  expect((await saves("  ")).ok).toBe(true);
  expect((await saves("office@example.com, nope")).ok).toBe(false);
  expect((await saves("office@example.com,")).ok).toBe(false);
  expect((await saves("office@example.com, boss@example.com")).ok).toBe(true);
});

test("a confirmation needs an email field of the form", async () => {
  const email = withControl({ name: "email" });
  const plain = { ...FIELD, control: { type: "text", name: "plain", default: "" } };
  const id = await savedId();
  const saves = (confirmationField: string) =>
    saveFormAction({
      ...FORM,
      ...SAVED,
      id,
      fields: [email, plain],
      options: { ...CONTACT_OPTIONS, sendConfirmation: true, confirmationField },
    });

  expect((await saves("")).ok).toBe(false);
  expect((await saves("plain")).ok).toBe(false);
  expect((await saves("missing")).ok).toBe(false);
  expect((await saves("email")).ok).toBe(true);
});

test("a custom form needs a target URL that is a path or an http URL, and no send to", async () => {
  const id = await savedId();
  const saves = (targetUrl: string) =>
    saveFormAction({ ...FORM, id, options: { ...DEFAULT_FORM_OPTIONS, type: "custom", targetUrl } });

  expect(await saves("")).toEqual({ ok: false, error: "The target URL is required." });
  expect((await saves("api/contact")).ok).toBe(false);
  expect((await saves("javascript:alert(1)")).ok).toBe(false);
  expect((await saves("//evil.example/hook")).ok).toBe(false);
  expect((await saves("/api/contact")).ok).toBe(true);
  expect((await saves("https://example.com/hook")).ok).toBe(true);
});

test("a form stored with the removed storeSubmission option loads without it and saves again", async () => {
  const id = await savedId();
  await storeOldStoreSubmissionOff(id);

  const found = await findForm(id);
  expect(found?.options).not.toHaveProperty("storeSubmission");
  expect((await saveFormAction({ ...FORM, id, options: found!.options })).ok).toBe(true);
});

test("a save rejects options of the wrong shape", async () => {
  const id = await savedId();
  const saves = (options: unknown) => saveFormAction({ ...FORM, id, options });

  expect((await saves(undefined)).ok).toBe(false);
  expect((await saves({ ...CONTACT_OPTIONS, type: "poll" })).ok).toBe(false);
  expect((await saves({ ...CONTACT_OPTIONS, evil: 1 })).ok).toBe(false);
  expect((await saves({ ...CONTACT_OPTIONS, successText: [{ tag: "script", children: [] }] })).ok).toBe(false);
});

test("a stored form can be read by its id and by its name", async () => {
  const id = await savedId();

  expect((await loadForm(id))?.title).toBe("Contact");
  expect((await findFormByName("contact"))?.id).toBe(id);
  expect(await loadForm(999)).toBeUndefined();
  expect(await findFormByName("missing")).toBeUndefined();
});

const FILE_CONTROL = {
  fileTypes: ["application/pdf", "image/png"],
  maxFileSize: 2 * 1024 * 1024,
  sizeVariants: { medium: 640 },
  uploadValidTime: 3600,
  multiple: true,
  maxFiles: 3,
};

test("a file field survives the round trip with the upload location of its form", async () => {
  const field = plainField("fileupload", { ...FILE_CONTROL, required: true }, { name: "cv" });
  const id = await savedId({ ...FORM, fields: [field] });

  const located = { ...field, control: { ...field.control, uploadLocation: `forms/${id}` } };
  expect((await findForm(id))?.fields).toEqual([located]);
});

test("a private file field keeps private and the type form through a save", async () => {
  const field = plainField("fileupload", { ...FILE_CONTROL, private: true, uploadType: "form" }, { name: "cv" });
  const id = await savedId({ ...FORM, fields: [field] });

  expect((await findForm(id))?.fields[0].control).toMatchObject({ private: true, uploadType: "form" });
});

test("a save writes the upload location of its form over a posted one", async () => {
  const id = await savedId();
  const field = plainField("fileupload", { ...FILE_CONTROL, uploadLocation: "../other" }, { name: "cv" });

  const result = await saveFormAction({ ...FORM, id, fields: [field] });

  expect(result.ok && result.form.fields[0].control).toMatchObject({ uploadLocation: `forms/${id}` });
});

test("a custom form with a file field needs a prepare URL", async () => {
  const fields = [plainField("fileupload", FILE_CONTROL, { name: "cv" })];
  const custom = { ...DEFAULT_FORM_OPTIONS, type: "custom" as const, targetUrl: "/api/jobs" };
  const saves = (prepareUrl?: string) => saveFormAction({ ...FORM, fields, options: { ...custom, prepareUrl } });

  expect(await saves()).toEqual({ ok: false, error: "A form with a file field needs a prepare URL." });
  expect(await saves(" ")).toEqual({ ok: false, error: "A form with a file field needs a prepare URL." });
  expect((await saves("//evil.example/prepare")).ok).toBe(false);
  expect((await saves("/api/jobs/prepare")).ok).toBe(true);
});

test("a contact form saves with a prepare URL left from the custom type", async () => {
  const result = await saveFormAction({ ...FORM, options: { ...CONTACT_OPTIONS, prepareUrl: "/api/prepare" } });

  expect(result.ok).toBe(true);
});

test("a custom form without a file field saves with no prepare URL", async () => {
  const options = { ...DEFAULT_FORM_OPTIONS, type: "custom" as const, targetUrl: "/api/jobs" };

  expect((await saveFormAction({ ...FORM, options })).ok).toBe(true);
});

test.each<[string, Record<string, unknown>]>([
  ["no types", { fileTypes: [] }],
  ["a type the bucket does not accept", { fileTypes: ["text/plain"] }],
  ["a size that is not a whole number", { maxFileSize: 1.5 }],
  ["a size of 0", { maxFileSize: 0 }],
  ["a size above the largest limit of the types", { maxFileSize: 11 * 1024 * 1024 }],
  ["a variant label that is not lowercase letters", { sizeVariants: { Medium: 640 } }],
  ["a variant edge that is not a positive whole number", { sizeVariants: { medium: 0 } }],
  ["a wait time that is not a positive whole number", { uploadValidTime: -1 }],
  ["max files on a single-file field", { multiple: false, maxFiles: 2 }],
  ["max files below 2 on a multiple field", { maxFiles: 1 }],
  ["no max files on a multiple field", { maxFiles: undefined }],
  ["a default value", { default: [] }],
  ["private as text", { private: "yes" }],
  ["private with no upload type", { private: true }],
  ["private with another upload type", { private: true, uploadType: "profile" }],
  ["an upload type and no private", { uploadType: "form" }],
  ["an upload type and private off", { private: false, uploadType: "form" }],
])("a save rejects a file field with %s", async (_name, change) => {
  const field = plainField("fileupload", { ...FILE_CONTROL, ...change }, { name: "cv" });

  const result = await saveFormAction({ ...FORM, fields: [field] });

  expect(result).toMatchObject({ ok: false, error: expect.stringContaining('Field "cv"') });
});

test("a control id with whitespace or a type that is not text is rejected", async () => {
  const saves = (id: unknown) => saveFormAction({ ...FORM, fields: [withControl({ id })] });

  expect(await saves("my id")).toMatchObject({ ok: false, error: expect.stringContaining('Field "your_email"') });
  expect((await saves("a\tb")).ok).toBe(false);
  expect((await saves(5)).ok).toBe(false);
  expect((await saves("")).ok).toBe(false);
  expect((await saves("email-input")).ok).toBe(true);
});

test("a save rejects two fields that use the same control id", async () => {
  const first = withControl({ id: "shared" });
  const second = withControl({ id: "shared", name: "other" });

  const result = await saveFormAction({ ...FORM, fields: [first, second] });

  expect(result).toMatchObject({ ok: false, error: expect.stringContaining("The id is used twice.") });
});

test("a hidden control may have an id", async () => {
  const hidden = { control: { type: "hidden", name: "h", id: "campaign-field" } };

  expect((await saveFormAction({ ...FORM, fields: [hidden] })).ok).toBe(true);
});
