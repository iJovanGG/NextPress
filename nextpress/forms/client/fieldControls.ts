import type { ControlDeclaration } from "NextPress/components/input-controls/types";
import type { StoredFormField } from "../shared/formTypes";

// The control that edits or previews a field's value: the stored control.
export function controlDeclaration(field: { control: object }): ControlDeclaration {
  return field.control as ControlDeclaration;
}

// What edits the default value. A hidden field's own control shows nothing, and
// its value is text.
export function defaultControlDeclaration(field: StoredFormField): ControlDeclaration {
  if (field.control.type === "hidden") return { type: "text", name: field.control.name };
  return controlDeclaration(field);
}
