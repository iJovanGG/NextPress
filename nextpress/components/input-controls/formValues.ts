import type { ControlDeclaration, ControlType } from "./types";

// No "use client": server actions decode posted forms with it.

function lastString(formData: FormData, name: string): string | undefined {
  const entries = formData.getAll(name);
  const last = entries[entries.length - 1];
  return typeof last === "string" ? last : undefined;
}

// Keeps the empty string: an emptied text field is a value, not an absence.
export function readStringValue(formData: FormData, name: string): unknown {
  return lastString(formData, name);
}

// A non-numeric entry is returned as posted, so the validator reports it.
export function readNumberValue(formData: FormData, name: string): unknown {
  const raw = lastString(formData, name);
  if (raw === undefined || raw.trim() === "") return undefined;

  const parsed = Number(raw);
  return Number.isNaN(parsed) ? raw : parsed;
}

export function readSelectValue(formData: FormData, name: string): unknown {
  const raw = lastString(formData, name);
  return raw === "" ? undefined : raw;
}

// A multiple select posts one entry for each chosen option.
export function readMultipleSelectValue(formData: FormData, name: string): unknown {
  const chosen = formData
    .getAll(name)
    .filter((entry): entry is string => typeof entry === "string");
  return chosen.length === 0 ? undefined : chosen;
}

// The composite controls post one hidden input with their JSON value.
export function readJsonValue(formData: FormData, name: string): unknown {
  const raw = lastString(formData, name);
  if (raw === undefined || raw === "") return undefined;

  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

const READERS = {
  text: readStringValue,
  textarea: readStringValue,
  attributes: readStringValue,
  html: readStringValue,
  svg: readStringValue,
  css: readStringValue,
  color: readStringValue,
  number: readNumberValue,
  date: readStringValue,
  datetime: readStringValue,
  time: readStringValue,
  select: readSelectValue,
  multiselect: readJsonValue,
  searchselect: readStringValue,
  radio: readStringValue,
  toggles: readJsonValue,
  boolean: readJsonValue,
  dimensions: readJsonValue,
  length: readJsonValue,
  gradient: readJsonValue,
  boxshadow: readJsonValue,
  transform: readJsonValue,
  filter: readJsonValue,
  transition: readJsonValue,
  textshadow: readJsonValue,
  typography: readJsonValue,
  richtext: readJsonValue,
  filepicker: readJsonValue,
  gallery: readJsonValue,
  icon: readJsonValue,
  fileupload: readJsonValue,
  repeater: readJsonValue,
  hidden: readJsonValue,
} satisfies Record<ControlType, (formData: FormData, name: string) => unknown>;

// Reads one control's posted value back into its typed form. The name comes
// from the declaration, so a name the form did not declare is never read.
export function readFormValue(
  field: ControlDeclaration,
  formData: FormData
): unknown {
  const read =
    field.type === "select" && field.multiple
      ? readMultipleSelectValue
      : READERS[field.type];

  return read(formData, field.name);
}
