import { insertForm, isFormNameTaken, replaceForm } from "NextPress/db/queries/forms";
import { isFileField, type StoredFormField } from "../shared/formTypes";
import type { SaveFormInput, SaveFormResult } from "../shared/saveFormTypes";
import { fieldsProblem } from "./validateFields";
import { formTransaction } from "./formChanges";
import type { FormOptions } from "../shared/formOptions";
import { isFormName } from "../shared/formTypes";
import { formOptionsProblem } from "./validateFormOptions";

function failure(error: string): SaveFormResult {
  return { ok: false, error };
}

async function nameProblem(name: string, id: number | undefined): Promise<string | undefined> {
  if (name === "") return "The name is required.";
  if (!isFormName(name)) return "The name must start with a letter and then use only letters, digits, _, . and -.";
  if (await isFormNameTaken(name, id)) return "Another form uses this name.";
  return undefined;
}

// A posted location is ignored, so the files of each form stay in its own folder.
function withUploadLocations(fields: StoredFormField[], formId: number): StoredFormField[] {
  return fields.map((field) => {
    if (!isFileField(field)) return field;
    return { ...field, control: { ...field.control, uploadLocation: `forms/${formId}` } };
  });
}

// Replaces the whole form, or inserts one when no id is given.
export async function saveForm(input: SaveFormInput): Promise<SaveFormResult> {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title) return failure("The title is required.");

  const submitLabel = typeof input.submitLabel === "string" ? input.submitLabel.trim() : "";
  if (!submitLabel) return failure("The submit label is required.");

  const fieldProblem = fieldsProblem(input.fields);
  if (fieldProblem) return failure(fieldProblem);

  // fieldsProblem has checked the shape.
  const fields = input.fields as StoredFormField[];

  const { id } = input;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const nameError = await nameProblem(name, id);
  if (nameError) return failure(nameError);

  const optionsError = formOptionsProblem(input.options, fields);
  if (optionsError) return failure(optionsError);

  // formOptionsProblem has checked the shape.
  const values = { title, name, submitLabel, fields, options: input.options as FormOptions };

  if (id === undefined) {
    // The location needs the new id, so the fields are written again after the insert.
    const inserted = await formTransaction(async (tx) => {
      const created = await insertForm(values, tx);
      return replaceForm(created.id, { ...values, fields: withUploadLocations(fields, created.id) }, tx);
    });
    return { ok: true, form: inserted! };
  }

  const located = { ...values, fields: withUploadLocations(fields, id) };
  const form = await formTransaction((tx) => replaceForm(id, located, tx));
  return form ? { ok: true, form } : failure("This form no longer exists.");
}
