import { storedFields } from "NextPress/forms/shared/storedFields";
import { validateFields, type CheckedSubmission } from "../shared/formChecks";
import type { StoredFormField } from "../shared/formTypes";

// The check of a form that comes from the database. A form in code passes its factory fields to validateFields.
export function validateStoredFields(
  form: { fields: readonly StoredFormField[] },
  data: unknown,
  zone?: { timeZone: unknown }
): CheckedSubmission {
  return validateFields({ fields: storedFields(form.fields) }, data, zone);
}
