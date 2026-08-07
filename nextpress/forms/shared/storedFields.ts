import { storedControl } from "NextPress/components/input-controls/factory/storedControl";
import type { FormField, StoredFormField } from "./formTypes";

// No "use client": the server checks a stored form with these.

// One form field for each stored field, so a memoized field keeps its identity.
const fieldCache = new WeakMap<StoredFormField, FormField>();

// The stored edge of a field: a form from the database, the builder canvas.
export function storedField(field: StoredFormField): FormField {
  const cached = fieldCache.get(field);
  if (cached) return cached;

  const converted = { ...field, control: storedControl(field.control) };
  fieldCache.set(field, converted);
  return converted;
}

export function storedFields(fields: readonly StoredFormField[]): FormField[] {
  return fields.map(storedField);
}
