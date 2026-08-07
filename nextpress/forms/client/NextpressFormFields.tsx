"use client";

import type { FormField } from "../shared/formTypes";
import { useFormInternals } from "./NextpressFormContext";

function namedFields(fields: FormField[], names: string[]): FormField[] {
  const found = names.map((name) => fields.find((field) => field.control.name === name));
  return found.filter((field) => field !== undefined);
}

// Shows the named fields in that order, or all fields with no names.
// A field in two groups shows twice, and a required field that no group shows blocks Send with no visible error.
export default function NextpressFormFields({ controlNames }: { controlNames?: string[] }) {
  const { fields, renderField } = useFormInternals();
  const shown = controlNames ? namedFields(fields, controlNames) : fields;

  return <div className="np-core-form__fields">{shown.map(renderField)}</div>;
}
