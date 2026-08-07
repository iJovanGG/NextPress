import { isRecord } from "NextPress/helpers/isRecord";
import { validateFileChoices } from "NextPress/components/input-controls/basicValidators";
import { isTimeZone, localTextToUtc } from "NextPress/helpers/siteDateFormat";
import { isEmpty, REQUIRED } from "NextPress/components/input-controls/factory/defineControl";
import { EMAIL_PATTERN } from "NextPress/components/input-controls/factory/emailPattern";
import { isFileField, type FileField, type FormField } from "./formTypes";

// No "use client": the server checks a submission with the same rules as the browser.

export { EMAIL_PATTERN };

export type FieldErrors = Record<string, string>;

export interface CheckedSubmission {
  // The value of each field that a submission carries, by field name.
  values: Record<string, unknown>;
  fieldErrors: FieldErrors;
}

export function fieldValueProblem(field: FormField, value: unknown): string | undefined {
  return field.control.validate(value);
}

// A file field before its upload: the value is the chosen files, not upload ids.
export function fileChoicesProblem(field: FileField, files: unknown): string | undefined {
  if (isEmpty(files)) return field.control.required ? REQUIRED : undefined;
  return validateFileChoices(field.control, files);
}

function fileChoiceErrors(fileFields: readonly FileField[], values: Record<string, unknown>): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of fileFields) {
    const problem = fileChoicesProblem(field, values[field.control.name]);
    if (problem) errors[field.control.name] = problem;
  }
  return errors;
}

// The check before a prepare. The values hold no file fields: a prepare sends the file descriptions itself.
export function checkPreparedFields(fields: readonly FormField[], values: Record<string, unknown>): CheckedSubmission {
  const otherFields = fields.filter((field) => !isFileField(field));
  const checked = validateFields({ fields: otherFields }, values);
  const fileErrors = fileChoiceErrors(fields.filter(isFileField), values);
  return { values: checked.values, fieldErrors: { ...checked.fieldErrors, ...fileErrors } };
}

function submittedValue(field: FormField, value: unknown): unknown {
  return isEmpty(value) ? field.control.emptyValue() : value;
}

// A submission does not carry a field with sendInSubmit off, so the server cannot check it.
// The browser holds every value, so it checks the field.
function isChecked(field: FormField, posted: Record<string, unknown>): boolean {
  return field.sendInSubmit !== false || Object.hasOwn(posted, field.control.name);
}

const NO_ZONE = "The time zone of your browser is not known.";
const NO_SUCH_TIME = "That time does not exist in your time zone.";

function validZone(timeZone: unknown): string | undefined {
  return typeof timeZone === "string" && isTimeZone(timeZone) ? timeZone : undefined;
}

// The UTC instant of a local datetime text in the zone, or the reason that it has none.
function utcInstantOf(local: string, timeZone: unknown): { instant: string } | { problem: string } {
  const zone = validZone(timeZone);
  if (!zone) return { problem: NO_ZONE };

  const instant = localTextToUtc(local, zone);
  return instant ? { instant } : { problem: NO_SUCH_TIME };
}

function isFilledText(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

// Checks every field of the form, and ignores keys of `data` that name no field.
// The browser omits `zone` and keeps a datetime as local text; a server passes `{ timeZone }` and gets the UTC instant.
export function validateFields(
  form: { fields: readonly FormField[] },
  data: unknown,
  zone?: { timeZone: unknown }
): CheckedSubmission {
  const posted = isRecord(data) ? data : {};
  const values: Record<string, unknown> = {};
  const fieldErrors: FieldErrors = {};

  for (const field of form.fields.filter((candidate) => isChecked(candidate, posted))) {
    const name = field.control.name;
    const value = posted[name];
    const problem = fieldValueProblem(field, value);
    if (problem) fieldErrors[name] = problem;
    if (field.sendInSubmit !== false) values[name] = submittedValue(field, value);

    const local = values[name];
    if (!zone || problem || field.control.type !== "datetime" || !isFilledText(local)) continue;

    const utc = utcInstantOf(local, zone.timeZone);
    if ("problem" in utc) fieldErrors[name] = utc.problem;
    else values[name] = utc.instant;
  }

  return { values, fieldErrors };
}
