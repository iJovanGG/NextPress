import { hiddenControl } from "NextPress/components/input-controls/factory/hiddenControl";
import { storedField } from "NextPress/forms/shared/storedFields";
import { expect, test } from "vitest";
import { validateFields } from "NextPress/forms/shared/formChecks";
import type { FileUploadFormControl, FormField, StoredFormControl, StoredFormField } from "NextPress/forms/shared/formTypes";

const OPTIONS = [
  { label: "Red", value: "red" },
  { label: "Blue", value: "blue" },
];

// The control has no name: the helper gives it the name of the field.
type NamelessControl = Record<string, unknown> & { type: FormField["control"]["type"] };

function field(
  name: string,
  control: NamelessControl,
  extra: Partial<StoredFormField> & { required?: boolean } = {}
): FormField {
  const { required, ...fieldExtra } = extra;
  const named = { ...control, name, ...(required ? { required } : {}) } as StoredFormControl;
  return storedField({ label: name, sendInSubmit: true, control: named, ...fieldExtra });
}

function errorsOf(fields: FormField[], data: unknown) {
  return validateFields({ fields }, data).fieldErrors;
}

test("a required field rejects a missing, empty or cleared value", () => {
  const fields = [
    field("name", { type: "text" }, { required: true }),
    field("tags", { type: "toggles", options: OPTIONS }, { required: true }),
    field("age", { type: "number" }, { required: true }),
  ];

  const errors = errorsOf(fields, { name: "", tags: [] });

  expect(errors).toEqual({
    name: "This field is required.",
    tags: "This field is required.",
    age: "This field is required.",
  });
});

test("a required checkbox must be on", () => {
  const fields = [field("agree", { type: "boolean" }, { required: true, sendInSubmit: false })];

  expect(errorsOf(fields, { agree: false })).toEqual({ agree: "This field is required." });
  expect(errorsOf(fields, { agree: true })).toEqual({});
});

test("a field with send in submit off is checked only when the data holds its key", () => {
  const fields = [field("agree", { type: "boolean" }, { required: true, sendInSubmit: false })];

  expect(errorsOf(fields, { agree: undefined })).toEqual({ agree: "This field is required." });
  expect(errorsOf(fields, {})).toEqual({});
});

test("an optional empty field passes and is sent as an empty value of its type", () => {
  const fields = [
    field("name", { type: "text" }),
    field("age", { type: "number" }),
    field("agree", { type: "boolean" }),
    field("tags", { type: "toggles", options: OPTIONS }),
    field("many", { type: "select", options: OPTIONS, multiple: true }),
    field("one", { type: "select", options: OPTIONS }),
  ];

  const result = validateFields({ fields }, {});

  expect(result.fieldErrors).toEqual({});
  expect(result.values).toEqual({ name: "", age: null, agree: false, tags: [], many: [], one: "" });
});

test("text rules: regex, min and max length, email and url input types", () => {
  const fields = [
    field("code", { type: "text", regex: "^[A-Z]{3}$" }),
    field("short", { type: "text", minLength: 3 }),
    field("long", { type: "text", maxLength: 2 }),
    field("email", { type: "text", inputType: "email" }),
    field("site", { type: "text", inputType: "url" }),
  ];

  const errors = errorsOf(fields, { code: "abc", short: "ab", long: "abc", email: "nope", site: "nope" });

  expect(Object.keys(errors).sort()).toEqual(["code", "email", "long", "short", "site"]);
  expect(errorsOf(fields, { code: "ABC", short: "abc", long: "ab", email: "a@b.co", site: "https://x.io" })).toEqual(
    {}
  );
});

test("number, date and time limits", () => {
  const fields = [
    field("count", { type: "number", min: 1, max: 5 }),
    field("day", { type: "date", min: "2026-01-01", max: "2026-12-31" }),
    field("hour", { type: "time", min: "08:00", max: "18:00" }),
  ];

  const errors = errorsOf(fields, { count: 9, day: "2027-02-01", hour: "07:00" });

  expect(Object.keys(errors).sort()).toEqual(["count", "day", "hour"]);
  expect(errorsOf(fields, { count: 3, day: "2026-06-01", hour: "12:00" })).toEqual({});
});

test("a value of the wrong type is an error", () => {
  const fields = [
    field("count", { type: "number" }),
    field("name", { type: "text" }),
    field("agree", { type: "boolean" }),
    field("tags", { type: "toggles", options: OPTIONS }),
    field("color", { type: "radio", options: OPTIONS }),
  ];

  const errors = errorsOf(fields, { count: "5", name: 7, agree: "yes", tags: "red", color: "green" });

  expect(Object.keys(errors).sort()).toEqual(["agree", "color", "count", "name", "tags"]);
});

test("the values hold only fields sent in submit, and unknown keys are ignored", () => {
  const fields = [
    field("name", { type: "text" }),
    field("agree", { type: "boolean" }, { required: true, sendInSubmit: false }),
  ];

  const result = validateFields({ fields }, { name: "Ana", agree: true, admin: true });

  expect(result.fieldErrors).toEqual({});
  expect(result.values).toEqual({ name: "Ana" });
});

test("a hidden field takes the sent value and is checked as text", () => {
  const fields: FormField[] = [{ control: hiddenControl({ name: "campaign", default: "spring" }) }];

  expect(validateFields({ fields }, { campaign: "summer" }).values).toEqual({ campaign: "summer" });
  expect(errorsOf(fields, { campaign: 5 })).toEqual({ campaign: expect.any(String) });
});

test("data that is not an object counts as no values", () => {
  const fields = [field("name", { type: "text" }, { required: true })];

  expect(errorsOf(fields, "nope")).toEqual({ name: "This field is required." });
});

const ID_A = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const ID_B = "7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const ID_C = "8b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

const FILE: Omit<FileUploadFormControl, "name"> = {
  type: "fileupload",
  fileTypes: ["application/pdf"],
  maxFileSize: 1024 * 1024,
  uploadLocation: "forms/7",
  uploadValidTime: 3600,
  multiple: false,
};

test("a file field takes an array of upload ids up to its largest count", () => {
  const single = [field("cv", FILE)];
  const multiple = [field("docs", { ...FILE, multiple: true, maxFiles: 2 })];

  expect(errorsOf(single, { cv: ID_A })).toEqual({ cv: expect.any(String) });
  expect(errorsOf(single, { cv: ["not-a-uuid"] })).toEqual({ cv: expect.any(String) });
  expect(errorsOf(single, { cv: [ID_A, ID_B] })).toEqual({ cv: expect.any(String) });
  expect(errorsOf(multiple, { docs: [ID_A, ID_B, ID_C] })).toEqual({ docs: expect.any(String) });
  expect(errorsOf(single, { cv: [ID_A] })).toEqual({});
  expect(errorsOf(multiple, { docs: [ID_A, ID_B] })).toEqual({});
});

test("a required file field needs one file, and an optional one is sent as an empty list", () => {
  expect(errorsOf([field("cv", FILE, { required: true })], { cv: [] })).toEqual({ cv: "This field is required." });

  const optional = validateFields({ fields: [field("cv", FILE)] }, {});

  expect(optional.fieldErrors).toEqual({});
  expect(optional.values).toEqual({ cv: [] });
});
