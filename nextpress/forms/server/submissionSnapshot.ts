import type { StoredForm } from "NextPress/db/queries/forms";
import { isEmailField } from "../shared/formOptions";
import { isFileField, storedFilesOf, type SubmissionField } from "../shared/formTypes";

// What a submission stores about itself at send time, so a later change of the form does not change it.
export interface SubmissionSnapshot {
  fields: SubmissionField[];
  submittedBy: string | null;
  uploadIds: string[];
}

// The fields the submission carries, in the order of the form. A field with no label shows under its name.
function fieldsOf(form: StoredForm, values: Record<string, unknown>): SubmissionField[] {
  const sent = form.fields.filter((field) => Object.hasOwn(values, field.control.name));
  return sent.map((field) => ({
    name: field.control.name,
    label: field.label || field.control.name,
    type: field.control.type,
    value: values[field.control.name],
  }));
}

// The confirmation field, or else the first email field of the form.
function submitterField(form: StoredForm): string | undefined {
  const emailFields = form.fields.filter(isEmailField).map((field) => field.control.name);
  const { confirmationField } = form.options;
  if (confirmationField && emailFields.includes(confirmationField)) return confirmationField;
  return emailFields[0];
}

function submitterOf(form: StoredForm, values: Record<string, unknown>): string | null {
  const field = submitterField(form);
  const value = field === undefined ? undefined : values[field];
  return typeof value === "string" && value !== "" ? value : null;
}

function uploadIdsOf(form: StoredForm, values: Record<string, unknown>): string[] {
  const fileFields = form.fields.filter(isFileField);
  return fileFields.flatMap((field) => storedFilesOf(field, values).map((file) => file.uploadId));
}

// From the stored values, after the file commit.
export function submissionSnapshot(form: StoredForm, values: Record<string, unknown>): SubmissionSnapshot {
  return {
    fields: fieldsOf(form, values),
    submittedBy: submitterOf(form, values),
    uploadIds: uploadIdsOf(form, values),
  };
}
