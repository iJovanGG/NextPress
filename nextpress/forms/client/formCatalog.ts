import type { FormIconName } from "./formIcons";
import type { StoredFormControl, StoredFormField } from "../shared/formTypes";

type WithoutName<Control> = Control extends unknown ? Omit<Control, "name"> : never;

// What a field placed from an entry starts with. Its control has no name: the builder makes it.
export type FieldStart = Omit<StoredFormField, "control"> & { control: WithoutName<StoredFormControl> };

export interface FormCatalogEntry {
  id: string;
  label: string;
  icon: FormIconName;
  start: FieldStart;
}

// A field with a label, which every type has except hidden.
function visible(label: string, control: WithoutName<StoredFormControl>): FieldStart {
  return { label, sendInSubmit: true, control };
}

// A new option field starts with these, because a save needs at least one option.
const STARTER_OPTIONS = [
  { label: "Option 1", value: "option_1" },
  { label: "Option 2", value: "option_2" },
];

// Email, Phone and URL are text fields with a preset input type.
export const FORM_CATALOG: readonly FormCatalogEntry[] = [
  { id: "text", label: "Text", icon: "text", start: visible("Text", { type: "text", inputType: "text" }) },
  { id: "email", label: "Email", icon: "email", start: visible("Email", { type: "text", inputType: "email" }) },
  { id: "phone", label: "Phone", icon: "phone", start: visible("Phone", { type: "text", inputType: "tel" }) },
  { id: "url", label: "URL", icon: "url", start: visible("URL", { type: "text", inputType: "url" }) },
  { id: "textarea", label: "Textarea", icon: "textarea", start: visible("Textarea", { type: "textarea" }) },
  { id: "number", label: "Number", icon: "number", start: visible("Number", { type: "number" }) },
  { id: "checkbox", label: "Checkbox", icon: "checkbox", start: visible("Checkbox", { type: "boolean", display: "checkbox" }) },
  {
    id: "select",
    label: "Select",
    icon: "select",
    start: visible("Select", { type: "select", options: STARTER_OPTIONS }),
  },
  {
    id: "multiselect",
    label: "Multi-select",
    icon: "multiselect",
    start: visible("Multi-select", { type: "select", multiple: true, options: STARTER_OPTIONS }),
  },
  { id: "radio", label: "Radio", icon: "radio", start: visible("Radio", { type: "radio", options: STARTER_OPTIONS }) },
  {
    id: "toggles",
    label: "Toggles",
    icon: "toggles",
    start: visible("Toggles", { type: "toggles", options: STARTER_OPTIONS }),
  },
  { id: "date", label: "Date", icon: "date", start: visible("Date", { type: "date" }) },
  { id: "datetime", label: "Date and time", icon: "date", start: visible("Date and time", { type: "datetime" }) },
  { id: "time", label: "Time", icon: "time", start: visible("Time", { type: "time" }) },
  {
    id: "fileupload",
    label: "File upload",
    icon: "file",
    start: visible("File upload", {
      type: "fileupload",
      fileTypes: ["application/pdf"],
      maxFileSize: 10 * 1024 * 1024,
      // saveForm sets it.
      uploadLocation: "",
      multiple: false,
      uploadValidTime: 3600,
    }),
  },
  { id: "hidden", label: "Hidden", icon: "hidden", start: { control: { type: "hidden" } } },
];

export function catalogEntry(id: string): FormCatalogEntry | undefined {
  return FORM_CATALOG.find((entry) => entry.id === id);
}
