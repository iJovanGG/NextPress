import type { FormCatalogEntry } from "./formCatalog";
import type { SelectOption } from "NextPress/components/input-controls/types";
import { nameFromLabel, nameProblem, uniqueName } from "../shared/fieldNames";
import type { ControlPatch, StoredFormControl, StoredFormField } from "../shared/formTypes";

// A field while the builder edits it: the key identifies it, and the name of
// its control cannot, because the name changes as the admin types. A new field
// has never been saved, and only a new field gets its name from its label.
export type EditedField = StoredFormField & { key: string; isNew: boolean };

// The edits the form builder makes to a field list; each returns a new list.
// A `slot` is a position between fields, counted before the edit.

// The keys come from the position, not from chance: the server and the browser render the same ids.
export function toEditedFields(fields: readonly StoredFormField[]): EditedField[] {
  return fields.map((field, index) => ({ ...field, key: `field-${index}`, isNew: false }));
}

export function toFormFields(fields: readonly EditedField[]): StoredFormField[] {
  return fields.map(({ key: _key, isNew: _isNew, ...field }) => field);
}

// After a save, the fields with these keys are no longer new.
export function markSaved(fields: readonly EditedField[], savedKeys: ReadonlySet<string>): EditedField[] {
  return fields.map((field) => (savedKeys.has(field.key) ? { ...field, isNew: false } : field));
}

function namesExcept(fields: readonly EditedField[], key: string): Set<string> {
  return new Set(fields.filter((field) => field.key !== key).map((field) => field.control.name));
}

function derivedName(controlType: string, label: string, taken: ReadonlySet<string>): string {
  return uniqueName(nameFromLabel(label, controlType), taken);
}

export function fieldNameProblem(fields: readonly EditedField[], key: string): string | undefined {
  const field = fields.find((candidate) => candidate.key === key);
  return field && nameProblem(field.control.name, namesExcept(fields, key));
}

function freshKey(fields: readonly EditedField[]): string {
  const taken = new Set(fields.map((field) => field.key));
  let key = Math.random().toString(36).slice(2, 10);
  while (taken.has(key)) key = Math.random().toString(36).slice(2, 10);
  return key;
}

export function createField(fields: readonly EditedField[], entry: FormCatalogEntry): EditedField {
  const taken = new Set(fields.map((other) => other.control.name));
  const name = derivedName(entry.start.control.type, entry.start.label ?? entry.label, taken);
  const control = { ...entry.start.control, name } as StoredFormControl;
  return { ...entry.start, key: freshKey(fields), isNew: true, control };
}

export function insertField(fields: readonly EditedField[], field: EditedField, slot: number): EditedField[] {
  return [...fields.slice(0, slot), field, ...fields.slice(slot)];
}

export function removeField(fields: readonly EditedField[], key: string): EditedField[] {
  return fields.filter((field) => field.key !== key);
}

export function changeField(fields: readonly EditedField[], key: string, patch: Partial<StoredFormField>): EditedField[] {
  return fields.map((field) => (field.key === key ? { ...field, ...patch } : field));
}

// What is left of a default after the options changed: the values that are
// still options, or nothing.
function keptDefault(value: unknown, optionValues: ReadonlySet<string>): unknown {
  if (Array.isArray(value)) return keptList(value, optionValues);
  return keptValue(value, optionValues);
}

function keptList(values: unknown[], optionValues: ReadonlySet<string>): unknown[] | undefined {
  const kept = values.filter((entry) => typeof entry === "string" && optionValues.has(entry));
  if (kept.length === 0) return undefined;
  return kept;
}

function keptValue(value: unknown, optionValues: ReadonlySet<string>): unknown {
  if (typeof value === "string" && optionValues.has(value)) return value;
  return undefined;
}

// A change to the control of a field, which keeps its type.
export function changeControl(fields: readonly EditedField[], key: string, patch: ControlPatch): EditedField[] {
  const field = fields.find((candidate) => candidate.key === key);
  if (!field) return [...fields];

  return changeField(fields, key, { control: { ...field.control, ...patch } as StoredFormField["control"] });
}

// A default that names a removed option goes, so the field stays valid.
export function changeOptions(
  fields: readonly EditedField[],
  key: string,
  options: SelectOption[]
): EditedField[] {
  const field = fields.find((candidate) => candidate.key === key);
  if (!field) return [...fields];

  const optionValues = new Set(options.map((option) => option.value));
  return changeControl(fields, key, { options, default: keptDefault(field.control.default, optionValues) });
}

// The name of a new field follows the label until the admin edits the name. A saved
// field keeps its name, because a mail token or a submission may use it.
export function changeLabel(fields: readonly EditedField[], key: string, label: string): EditedField[] {
  const field = fields.find((candidate) => candidate.key === key);
  if (!field) return [...fields];

  const taken = namesExcept(fields, key);
  const follows = field.isNew && field.control.name === derivedName(field.control.type, field.label ?? "", taken);
  if (!follows) return changeField(fields, key, { label });

  const renamed = changeControl(fields, key, { name: derivedName(field.control.type, label, taken) });
  return changeField(renamed, key, { label });
}

// The copy sits right after the original. Its name counts on from the original
// name without its number, so `email_2` gives `email_3`.
export function duplicateField(fields: readonly EditedField[], key: string): EditedField[] {
  const index = fields.findIndex((field) => field.key === key);
  if (index < 0) return [...fields];

  const original = fields[index];
  const taken = new Set(fields.map((field) => field.control.name));
  const base = original.control.name.replace(/_\d+$/, "");
  // An HTML id must be unique in the form, so the copy has none.
  const control = { ...original.control, name: uniqueName(base, taken), id: undefined };
  const copy = { ...original, key: freshKey(fields), isNew: true, control };
  return insertField(fields, copy, index + 1);
}

export function moveField(fields: readonly EditedField[], key: string, slot: number): EditedField[] {
  const from = fields.findIndex((field) => field.key === key);
  if (from < 0) return [...fields];

  const rest = removeField(fields, key);
  const to = slot > from ? slot - 1 : slot;
  return insertField(rest, fields[from], to);
}
