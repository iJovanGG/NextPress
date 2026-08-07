import type {
  DateControlConfig,
  FileUploadControlConfig,
  NumberControlConfig,
  SelectOption,
  TextControlConfig,
  TextareaControlConfig,
  TimeControlConfig,
  TogglesControlConfig,
} from "./types";
import { limitLabel, maxBytesFor } from "NextPress/media/uploadPolicy";

// The validators a public bundle can use without the sanitizer and CSS scanner
// that validators.ts needs. The upload policy is the one runtime import: it has no imports.

type TextRules = Pick<TextControlConfig, "minLength" | "maxLength" | "regex">;
type TextareaRules = Pick<TextareaControlConfig, "maxLength">;
type NumberRules = Pick<NumberControlConfig, "min" | "max">;
type SelectRules = { options: SelectOption[] | string; multiple?: boolean };

export function validateText(
  field: TextRules,
  value: unknown
): string | undefined {
  const text = String(value);
  if (field.minLength !== undefined && text.length < field.minLength) {
    return `Must be at least ${field.minLength} characters`;
  }
  if (field.maxLength !== undefined && text.length > field.maxLength) {
    return `Must be at most ${field.maxLength} characters`;
  }
  if (field.regex && !new RegExp(field.regex).test(text)) {
    return "Invalid format";
  }
  return undefined;
}

export function validateTextarea(
  field: TextareaRules,
  value: unknown
): string | undefined {
  const text = String(value);
  if (field.maxLength !== undefined && text.length > field.maxLength) {
    return `Must be at most ${field.maxLength} characters`;
  }
  return undefined;
}

export function validateNumber(
  field: NumberRules,
  value: unknown
): string | undefined {
  const numeric = Number(value);
  if (Number.isNaN(numeric)) return "Must be a number";
  if (field.min !== undefined && numeric < field.min) {
    return `Must be at least ${field.min}`;
  }
  if (field.max !== undefined && numeric > field.max) {
    return `Must be at most ${field.max}`;
  }
  return undefined;
}

type DateRules = Pick<DateControlConfig, "min" | "max">;
type TimeRules = Pick<TimeControlConfig, "min" | "max">;

// ISO strings of one shape sort the same as the moments they name.
function isoRangeProblem(
  field: DateRules | TimeRules,
  text: string
): string | undefined {
  if (field.min !== undefined && text < field.min) return `Must be ${field.min} or later`;
  if (field.max !== undefined && text > field.max) return `Must be ${field.max} or earlier`;
  return undefined;
}

export function validateDate(field: DateRules, value: unknown): string | undefined {
  const text = String(value);
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    new Date(`${text}T00:00:00Z`).toISOString().startsWith(text);
  if (!valid) return "Must be a date as YYYY-MM-DD";
  return isoRangeProblem(field, text);
}

export function validateDateTime(_field: object, value: unknown): string | undefined {
  const text = String(value);
  const shaped = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(text);
  const date = new Date(`${text}:00Z`);
  // A date that does not exist, such as 2026-02-30, rolls over to another day.
  const real = shaped && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
  return real ? undefined : "Must be a date and time as YYYY-MM-DDTHH:MM";
}

export function validateTime(field: TimeRules, value: unknown): string | undefined {
  const text = String(value);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) return "Must be a time as HH:MM";
  return isoRangeProblem(field, text);
}

// Only the inline form can be checked: options may instead name a server-side
// loader, whose result this has no way to await.
export function validateSelect(
  field: SelectRules,
  value: unknown
): string | undefined {
  if (!Array.isArray(field.options)) return undefined;

  const allowed = new Set(field.options.map((option) => option.value));

  const chosen = field.multiple
    ? Array.isArray(value)
      ? value
      : [value]
    : [value];

  for (const entry of chosen) {
    if (entry === "" || entry === undefined) continue;
    if (!allowed.has(String(entry))) return "Not one of the allowed options";
  }

  return undefined;
}

// A list of option values, each one once.
export function validateToggles(
  field: Pick<TogglesControlConfig, "options">,
  value: unknown
): string | undefined {
  if (!Array.isArray(value)) return "Must be a list";
  const allowed = new Set(field.options.map((option) => option.value));
  if (value.some((entry) => typeof entry !== "string" || !allowed.has(entry))) {
    return "Not one of the allowed options";
  }
  return new Set(value).size === value.length ? undefined : "An option is listed twice";
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

type FileCountRules = Pick<FileUploadControlConfig, "multiple" | "maxFiles">;

export function fileCountProblem(field: FileCountRules, count: number): string | undefined {
  const limit = field.multiple ? (field.maxFiles ?? 1) : 1;
  if (count <= limit) return undefined;
  return limit === 1 ? "Send only one file." : `Send at most ${limit} files.`;
}

// A list of upload ids. The host checks the minimum, because only it knows if
// the field is required.
export function validateFileUpload(field: FileCountRules, value: unknown): string | undefined {
  if (!Array.isArray(value) || !value.every(isUuid)) return "Must be a list of upload ids.";
  if (new Set(value).size !== value.length) return "The same file is sent twice.";
  return fileCountProblem(field, value.length);
}

// What the browser says about one chosen file, before its upload.
export interface FileChoice {
  name: string;
  type: string;
  size: number;
}

export type FileChoiceRules = Pick<FileUploadControlConfig, "fileTypes" | "maxFileSize" | "multiple" | "maxFiles">;

const MAX_FILE_NAME_LENGTH = 255;

function isFileChoice(value: unknown): value is FileChoice {
  if (typeof value !== "object" || value === null) return false;
  const { name, type, size } = value as Record<string, unknown>;
  return typeof name === "string" && typeof type === "string" && Number.isFinite(size);
}

// The part after the last / or \, so a name never holds a path.
export function cleanFileName(name: string): string {
  const baseName = name.split(/[/\\]/).pop() ?? "";
  return baseName.trim();
}

function fileNameProblem(name: string): string | undefined {
  if (name === "") return "A file has no name.";
  if (name.length > MAX_FILE_NAME_LENGTH) return `A file name is longer than ${MAX_FILE_NAME_LENGTH} characters.`;
  return undefined;
}

// The type and the size of one file. Prepare checks what the browser says, and the submit checks the verified values.
export function fileTypeAndSizeProblem(rules: FileChoiceRules, file: FileChoice): string | undefined {
  if (!rules.fileTypes.includes(file.type)) return `The file ${file.name} has a type that this field does not accept.`;
  if (file.size <= 0) return `The file ${file.name} is empty.`;

  const limit = Math.min(rules.maxFileSize, maxBytesFor(file.type));
  return file.size > limit ? `The file ${file.name} is larger than ${limitLabel(limit)}.` : undefined;
}

// The chosen files of a file control. The host checks the minimum, because only it knows if the field is required.
export function validateFileChoices(rules: FileChoiceRules, files: unknown): string | undefined {
  if (!Array.isArray(files) || !files.every(isFileChoice)) return "Must be a list of files.";

  const tooMany = fileCountProblem(rules, files.length);
  if (tooMany) return tooMany;

  for (const file of files) {
    const name = cleanFileName(file.name);
    // Not a spread: the type and the size of a browser File are getters, which a spread drops.
    const problem = fileNameProblem(name) ?? fileTypeAndSizeProblem(rules, { name, type: file.type, size: file.size });
    if (problem) return problem;
  }
  return undefined;
}
