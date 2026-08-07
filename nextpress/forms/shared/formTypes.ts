import type { BooleanControlConfig, TextControlConfig } from "NextPress/components/input-controls/types";
import type { RichTextNode } from "NextPress/components/input-controls/richtext";
import type { FieldWidths } from "./fieldWidths";
import type { FactoryControl } from "NextPress/components/input-controls/factory/defineControl";
import type {
  FileUploadFormControl,
  FormControl,
  FormControlType,
  StoredFormControlType,
  StoredFormControl,
} from "NextPress/components/input-controls/factory/controlTypes";

// No "use client": the save action validates with these on the server.

export type { FileUploadFormControl, FormControl, FormControlType, StoredFormControlType, StoredFormControl };


type KeysOfUnion<T> = T extends unknown ? keyof T : never;

// A change to the properties of a control. The settings pass typed values.
export type ControlPatch = { [Key in Exclude<KeysOfUnion<StoredFormControl>, "type">]?: unknown };

export const TEXT_INPUT_TYPES: readonly NonNullable<TextControlConfig["inputType"]>[] = ["text", "email", "tel", "url", "password"];

export const BOOLEAN_DISPLAYS: readonly NonNullable<BooleanControlConfig["display"]>[] = ["switch", "checkbox"];

// A form name is not a mail token, so it may still use "." and "-".
const FORM_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_.-]*$/;

export function isFormName(name: string): boolean {
  return FORM_NAME_PATTERN.test(name);
}

// A field name is the key of its value in a submission, and a mail token.
export const FIELD_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]*$/;

// Mail tokens that a form mail fills itself, so no field may use the name.
export const RESERVED_FIELD_NAMES: readonly string[] = ["fields", "formTitle"];

// One field of a form. The name of its control is the key a submission uses.
// A hidden field has only `control`.
export interface StoredFormField {
  label?: string;
  description?: RichTextNode[];
  // Whether a submission carries the value. A required agreement checkbox is the case for off.
  sendInSubmit?: boolean;
  // Missing for a field that has no width of its own on any container size.
  widths?: FieldWidths;
  // The input of the field, with its default value.
  control: StoredFormControl;
}

// A field of a form in code: its control comes from a factory, and can have a handler.
// A form that comes from the database goes through storedField first. A FormField is a valid StoredFormField.
export interface FormField extends Omit<StoredFormField, "control"> {
  control: FactoryControl;
}

const SHARED_FIELD_KEYS = ["label", "description", "sendInSubmit", "widths", "control"];

// The properties a field may have: the save rejects any other, and the builder
// shows a setting only for a property the field has.
const FIELD_KEYS: Record<StoredFormControlType, readonly string[]> = {
  text: SHARED_FIELD_KEYS,
  textarea: SHARED_FIELD_KEYS,
  number: SHARED_FIELD_KEYS,
  boolean: SHARED_FIELD_KEYS,
  select: SHARED_FIELD_KEYS,
  radio: SHARED_FIELD_KEYS,
  toggles: SHARED_FIELD_KEYS,
  date: SHARED_FIELD_KEYS,
  datetime: SHARED_FIELD_KEYS,
  time: SHARED_FIELD_KEYS,
  hidden: ["control"],
  fileupload: SHARED_FIELD_KEYS,
};

const COMMON_CONTROL_KEYS = ["type", "name", "id", "default", "required"];

// The properties each control type may have, for the same two uses.
const CONTROL_KEYS: Record<StoredFormControlType, readonly string[]> = {
  text: [...COMMON_CONTROL_KEYS, "placeholder", "inputType"],
  textarea: [...COMMON_CONTROL_KEYS, "placeholder", "rows"],
  number: [...COMMON_CONTROL_KEYS, "placeholder", "min", "max", "step"],
  boolean: [...COMMON_CONTROL_KEYS, "display"],
  select: [...COMMON_CONTROL_KEYS, "placeholder", "options", "multiple"],
  radio: [...COMMON_CONTROL_KEYS, "options"],
  toggles: [...COMMON_CONTROL_KEYS, "options"],
  date: [...COMMON_CONTROL_KEYS, "min", "max"],
  datetime: COMMON_CONTROL_KEYS,
  time: [...COMMON_CONTROL_KEYS, "min", "max"],
  hidden: ["type", "name", "id", "default"],
  fileupload: [
    "type",
    "name",
    "id",
    "required",
    "fileTypes",
    "maxFileSize",
    "sizeVariants",
    "uploadLocation",
    "uploadValidTime",
    "multiple",
    "maxFiles",
    "private",
    "uploadType",
  ],
};

export function isControlType(value: unknown): value is StoredFormControlType {
  return typeof value === "string" && Object.hasOwn(CONTROL_KEYS, value);
}

export function fieldKeys(type: StoredFormControlType): readonly string[] {
  return FIELD_KEYS[type];
}

export function controlKeys(type: StoredFormControlType): readonly string[] {
  return CONTROL_KEYS[type];
}

// A type that a stored form cannot hold has the properties that every visible field has.
export function fieldHas(type: FormControlType, key: keyof StoredFormField): boolean {
  const keys = FIELD_KEYS[type as StoredFormControlType] ?? SHARED_FIELD_KEYS;
  return keys.includes(key);
}

export function controlHas(type: StoredFormControlType, key: string): boolean {
  return CONTROL_KEYS[type].includes(key);
}

export type FileField = Omit<StoredFormField, "control"> & { control: FileUploadFormControl };

export function isFileField<Field extends { control: { type: string } }>(field: Field): field is Field & FileField {
  return field.control.type === "fileupload";
}

// A committed file as a submission stores it, from the uploads table. The URL is made from the key.
// No `private` means public.
export interface StoredFile {
  uploadId: string;
  name: string;
  key: string;
  private?: true;
}

function isStoredFile(value: unknown): value is StoredFile {
  if (typeof value !== "object" || value === null) return false;
  const { uploadId, name, key } = value as Record<string, unknown>;
  return typeof uploadId === "string" && typeof name === "string" && typeof key === "string";
}

// One field of a submission as it was at send time, so a later change of the form does not change it.
export interface SubmissionField {
  name: string;
  label: string;
  type: StoredFormControlType;
  value: unknown;
}

// The committed files in a stored file value. An item that is not a file is dropped.
export function storedFilesIn(value: unknown): StoredFile[] {
  return Array.isArray(value) ? value.filter(isStoredFile) : [];
}

// The committed files of a file field in stored values.
export function storedFilesOf(field: FileField, values: Record<string, unknown>): StoredFile[] {
  return storedFilesIn(values[field.control.name]);
}

// The upload ids of a file field in submitted or stored values. An item that is not text is dropped.
export function uploadIdsOf(field: FileField, values: Record<string, unknown>): string[] {
  const value = values[field.control.name];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

// A form as the upload steps read it. Two forms with the same name share the scope of their uploads.
export interface UploadForm {
  name: string;
  fields: readonly StoredFormField[];
}

// A developer error, so it throws and never reaches the visitor.
export function assertUploadFormName(formName: string): void {
  if (!isFormName(formName)) throw new Error(`[nextpress] the form name "${formName}" is not valid`);
}

// The scope of the uploads of a file field, from the prepare to the commit.
export function fileFieldScope(formName: string, field: FileField): string {
  assertUploadFormName(formName);
  return `${formName}:${field.control.name}`;
}
