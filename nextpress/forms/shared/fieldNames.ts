import { FIELD_NAME_PATTERN, RESERVED_FIELD_NAMES } from "./formTypes";

// The rules for a field name. The builder and the server both use them.

// Lower case, spaces, "." and "-" as "_", and only the characters a name allows. A result
// that does not start with a letter falls back to the control type.
export function nameFromLabel(label: string, fallback: string): string {
  const name = label
    .toLowerCase()
    .replace(/[\s.-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+$/, "");
  return /^[a-z]/.test(name) ? name : fallback;
}

// The base, or the base with the first number from 2 that no other name uses.
export function uniqueName(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;

  let number = 2;
  while (taken.has(`${base}_${number}`)) number++;
  return `${base}_${number}`;
}

// Why a name cannot be used, or undefined when it can.
export function nameProblem(name: string, takenByOthers: ReadonlySet<string>): string | undefined {
  if (!FIELD_NAME_PATTERN.test(name)) {
    return "The name must start with a letter and then use only letters, digits and _.";
  }
  if (RESERVED_FIELD_NAMES.includes(name)) return `The name ${name} is used by the form mails.`;
  if (takenByOthers.has(name)) return "Another field uses this name.";
  return undefined;
}
