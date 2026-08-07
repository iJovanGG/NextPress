import { isRecord } from "NextPress/helpers/isRecord";
import type { SelectOption } from "NextPress/components/input-controls/types";
import {
  validateControlValue,
  validateDate,
  validateDateTime,
  validateNumber,
  validateTime,
} from "NextPress/components/input-controls/validators";
import { isAllowedType, limitLabel, maxBytesFor } from "NextPress/media/uploadPolicy";
import { VARIANT_LABEL } from "NextPress/media/uploadResult";
import { isSafeHref, RICHTEXT_TAGS } from "NextPress/components/input-controls/richtext";
import { nameProblem } from "../shared/fieldNames";
import { widthsProblem } from "../shared/fieldWidths";
import { isNumber, numberOf, textOf } from "./typedValues";
import {
  BOOLEAN_DISPLAYS,
  controlKeys,
  fieldKeys,
  isControlType,
  TEXT_INPUT_TYPES,
  type StoredFormControlType,
  type StoredFormField,
} from "../shared/formTypes";

const RICHTEXT_ATTRIBUTES: readonly string[] = ["href", "target", "rel", "class"];

type Posted = Record<string, unknown>;

// The control already sanitizes, but a posted value skips the control.
export function richTextProblem(nodes: unknown, subject = "description"): string | undefined {
  if (!Array.isArray(nodes)) return `The ${subject} must be a list.`;

  for (const node of nodes) {
    if (typeof node === "string") continue;
    if (!isRecord(node)) return `The ${subject} has an invalid node.`;

    const { tag, attrs, children } = node;
    if (typeof tag !== "string" || !(RICHTEXT_TAGS as readonly string[]).includes(tag)) {
      return `The ${subject} uses a tag that is not allowed: ${String(tag)}.`;
    }

    if (attrs !== undefined) {
      if (!isRecord(attrs)) return `The ${subject} has invalid attributes.`;
      for (const [name, value] of Object.entries(attrs)) {
        if (!RICHTEXT_ATTRIBUTES.includes(name) || typeof value !== "string") {
          return `The ${subject} uses an attribute that is not allowed: ${name}.`;
        }
        if (name === "href" && !isSafeHref(value)) return `The ${subject} has a link that is not safe.`;
      }
    }

    if (children !== undefined) {
      const problem = richTextProblem(children, subject);
      if (problem) return problem;
    }
  }

  return undefined;
}

function isOption(option: unknown): option is SelectOption {
  return (
    isRecord(option) &&
    Object.keys(option).length === 2 &&
    typeof option.label === "string" &&
    option.label !== "" &&
    typeof option.value === "string" &&
    option.value !== ""
  );
}

function optionsProblem(control: Posted): string | undefined {
  const { options } = control;
  if (!Array.isArray(options) || options.length === 0) return "At least one option is required.";

  const values = new Set<string>();
  for (const option of options) {
    if (!isOption(option)) return "Each option needs a label and a value.";
    if (values.has(option.value)) return `The option value ${option.value} is used twice.`;
    values.add(option.value);
  }

  return undefined;
}

function inputTypeProblem(control: Posted): string | undefined {
  const known = control.inputType === undefined || (TEXT_INPUT_TYPES as readonly unknown[]).includes(control.inputType);
  return known ? undefined : "The input type is not known.";
}

function displayProblem(control: Posted): string | undefined {
  const known = control.display === undefined || (BOOLEAN_DISPLAYS as readonly unknown[]).includes(control.display);
  return known ? undefined : "The display is not known.";
}

function rowsProblem(control: Posted): string | undefined {
  const { rows } = control;
  if (rows === undefined) return undefined;

  const valid = Number.isInteger(rows) && (rows as number) >= 1 && (rows as number) <= 50;
  return valid ? undefined : "The rows must be a whole number from 1 to 50.";
}

function numberLimitsProblem(control: Posted): string | undefined {
  for (const key of ["min", "max", "step"]) {
    if (control[key] !== undefined && !isNumber(control[key])) return `The ${key} must be a number.`;
  }
  if (isNumber(control.step) && control.step <= 0) return "The step must be more than 0.";
  if (isNumber(control.min) && isNumber(control.max) && control.min > control.max) {
    return "The min must not be more than the max.";
  }
  return undefined;
}

// A date or a time, by its own validator.
function isoLimitsProblem(validate: typeof validateDate): (control: Posted) => string | undefined {
  return (control) => {
    for (const key of ["min", "max"]) {
      const bound = control[key];
      if (bound === undefined) continue;

      const problem = validate({}, bound);
      if (problem) return `The ${key}: ${problem}`;
    }

    const { min, max } = control;
    if (typeof min === "string" && typeof max === "string" && min > max) {
      return "The min must not be more than the max.";
    }
    return undefined;
  };
}

function isPositiveInteger(value: unknown): boolean {
  return Number.isInteger(value) && (value as number) > 0;
}

function fileTypesProblem(fileTypes: unknown): string | undefined {
  if (!Array.isArray(fileTypes) || fileTypes.length === 0) return "At least one file type is required.";
  const unknownType = fileTypes.find((type) => typeof type !== "string" || !isAllowedType(type));
  return unknownType === undefined ? undefined : `The file type ${String(unknownType)} is not allowed.`;
}

function sizeVariantsProblem(sizeVariants: unknown): string | undefined {
  if (sizeVariants === undefined) return undefined;
  if (!isRecord(sizeVariants)) return "The size variants must be an object.";

  for (const [label, edge] of Object.entries(sizeVariants)) {
    if (!VARIANT_LABEL.test(label)) return `The variant label ${label} must be lowercase letters only.`;
    if (!isPositiveInteger(edge)) return `The edge of the variant ${label} must be a positive whole number.`;
  }
  return undefined;
}

function maxFilesProblem(control: Posted): string | undefined {
  if (typeof control.multiple !== "boolean") return "Multiple must be true or false.";
  if (!control.multiple) return control.maxFiles === undefined ? undefined : "A single-file field has no max files.";

  const valid = isPositiveInteger(control.maxFiles) && (control.maxFiles as number) >= 2;
  return valid ? undefined : "The max files must be a whole number of 2 or more.";
}

function largestTypeLimit(fileTypes: string[]): number {
  const limits = fileTypes.map(maxBytesFor);
  return Math.max(...limits);
}

// Run after fileTypesProblem, so every type is allowed.
function maxFileSizeProblem(control: Posted): string | undefined {
  if (!isPositiveInteger(control.maxFileSize)) return "The max file size must be a positive whole number.";

  const typeLimit = largestTypeLimit(control.fileTypes as string[]);
  if ((control.maxFileSize as number) <= typeLimit) return undefined;
  return `The max file size must not be more than ${limitLabel(typeLimit)}.`;
}

function uploadValidTimeProblem(control: Posted): string | undefined {
  if (isPositiveInteger(control.uploadValidTime)) return undefined;
  return "The upload valid time must be a positive whole number.";
}

// A form from the builder serves its private files from the cpanel, which serves the type "form" only.
function privateProblem(control: Posted): string | undefined {
  if (control.private !== undefined && typeof control.private !== "boolean") return "Private must be true or false.";

  if (control.private !== true) {
    if (control.uploadType !== undefined) return "Only a private file field has an upload type.";
    return undefined;
  }

  if (control.uploadType !== "form") return 'A private file field must have the upload type "form".';
  return undefined;
}

function fileUploadProblem(control: Posted): string | undefined {
  return (
    privateProblem(control) ??
    fileTypesProblem(control.fileTypes) ??
    maxFileSizeProblem(control) ??
    sizeVariantsProblem(control.sizeVariants) ??
    uploadValidTimeProblem(control) ??
    maxFilesProblem(control)
  );
}

function selectProblem(control: Posted): string | undefined {
  if (control.multiple !== undefined && typeof control.multiple !== "boolean") {
    return "Multiple must be true or false.";
  }
  return optionsProblem(control);
}

// Each type's own rule for the properties that only it has. A type with none
// has none to check.
const OWN_PROBLEMS: Record<StoredFormControlType, (control: Posted) => string | undefined> = {
  text: inputTypeProblem,
  textarea: rowsProblem,
  number: numberLimitsProblem,
  boolean: displayProblem,
  select: selectProblem,
  radio: optionsProblem,
  toggles: optionsProblem,
  date: isoLimitsProblem(validateDate),
  datetime: () => undefined,
  time: isoLimitsProblem(validateTime),
  hidden: () => undefined,
  fileupload: fileUploadProblem,
};

function textDefaultProblem(control: Posted): string | undefined {
  return typeof control.default === "string" ? undefined : "The default value must be text.";
}

// A default that is a list of option values: each one is an option, once.
function listDefaultProblem(control: Posted): string | undefined {
  const rules = { type: "toggles" as const, options: control.options as SelectOption[] };
  return validateControlValue(rules, control.default);
}

// A default that is one option value.
function choiceDefaultProblem(control: Posted): string | undefined {
  if (typeof control.default !== "string") return "The default value must be one option.";
  const rules = { type: "select" as const, options: control.options as SelectOption[] };
  return validateControlValue(rules, control.default);
}

function numberDefaultProblem(control: Posted): string | undefined {
  if (!isNumber(control.default)) return "The default value must be a number.";
  return validateNumber({ min: numberOf(control.min), max: numberOf(control.max) }, control.default);
}

function isoDefaultProblem(validate: typeof validateDate): (control: Posted) => string | undefined {
  return (control) => {
    if (typeof control.default !== "string") return "The default value must be text.";
    return validate({ min: textOf(control.min), max: textOf(control.max) }, control.default);
  };
}

function datetimeDefaultProblem(control: Posted): string | undefined {
  if (typeof control.default !== "string") return "The default value must be text.";
  return validateDateTime({}, control.default);
}

// One option, or a list of options when the select takes several.
function selectDefaultProblem(control: Posted): string | undefined {
  if (control.multiple === true) return listDefaultProblem(control);
  return choiceDefaultProblem(control);
}

// Each type's own rule for the default value. A rule may rely on the type's
// own properties being valid: controlProblem checks them first.
const DEFAULT_PROBLEMS: Record<StoredFormControlType, (control: Posted) => string | undefined> = {
  text: textDefaultProblem,
  textarea: textDefaultProblem,
  number: numberDefaultProblem,
  boolean: (control) => (typeof control.default === "boolean" ? undefined : "The default value must be on or off."),
  select: selectDefaultProblem,
  radio: choiceDefaultProblem,
  toggles: listDefaultProblem,
  date: isoDefaultProblem(validateDate),
  datetime: datetimeDefaultProblem,
  time: isoDefaultProblem(validateTime),
  hidden: textDefaultProblem,
  // Unreachable: `default` is not a key of a file control.
  fileupload: () => "A file field has no default value.",
};

// The properties that a field of every type but hidden must have.
const VISIBLE_KEYS = ["label", "sendInSubmit"];

function placeholderProblem(control: Posted): string | undefined {
  if (control.placeholder !== undefined && typeof control.placeholder !== "string") {
    return "The placeholder must be text.";
  }
  return undefined;
}

// The HTML id of an input is optional, and it holds no whitespace.
function htmlIdProblem(id: unknown): string | undefined {
  if (id === undefined) return undefined;
  if (typeof id !== "string" || id === "" || /\s/.test(id)) return "The id must be text with no whitespace.";
  return undefined;
}

// What is wrong with the control of a field, or undefined.
function controlProblem(type: StoredFormControlType, control: Posted): string | undefined {
  const unknownKey = Object.keys(control).find((key) => !controlKeys(type).includes(key));
  if (unknownKey) return `A ${type} control does not have the property ${unknownKey}.`;

  if (typeof control.name !== "string") return "The name must be text.";
  const idError = htmlIdProblem(control.id);
  if (idError) return idError;
  if (control.required !== undefined && typeof control.required !== "boolean") return "Required must be true or false.";

  const ownProblem = placeholderProblem(control) ?? OWN_PROBLEMS[type](control);
  if (ownProblem) return ownProblem;

  if (control.default !== undefined) return DEFAULT_PROBLEMS[type](control);
  return undefined;
}

// What is wrong with one field alone, or undefined. The name rules need the
// other fields, so the caller checks those.
function fieldProblem(field: unknown): string | undefined {
  if (!isRecord(field)) return "Must be an object.";

  const { control } = field;
  if (!isRecord(control)) return "The control is required.";
  if (!isControlType(control.type)) return "The control type is not known.";

  const type = control.type;
  const keys = fieldKeys(type);

  const unknownKey = Object.keys(field).find((key) => !keys.includes(key));
  if (unknownKey) return `A ${type} field does not have the property ${unknownKey}.`;

  const missing = VISIBLE_KEYS.find((key) => keys.includes(key) && field[key] === undefined);
  if (missing) return `The ${missing} is required.`;

  if (field.label !== undefined && typeof field.label !== "string") return "The label must be text.";
  if (field.sendInSubmit !== undefined && typeof field.sendInSubmit !== "boolean") {
    return "Send in submit must be true or false.";
  }

  if (field.description !== undefined) {
    const problem = richTextProblem(field.description);
    if (problem) return problem;
  }

  if (field.widths !== undefined) {
    const problem = widthsProblem(field.widths);
    if (problem) return problem;
  }

  return controlProblem(type, control);
}

// The name of the control, or the position when it has no name.
function fieldLabel(field: unknown, index: number): string {
  const control = isRecord(field) ? field.control : undefined;
  return isRecord(control) && typeof control.name === "string" ? `"${control.name}"` : `${index + 1}`;
}

// The first problem of a posted field list, named by field, or undefined.
export function fieldsProblem(fields: unknown): string | undefined {
  if (!Array.isArray(fields)) return "The fields must be a list.";

  const htmlIds = new Set<string>();
  const names = new Set<string>();

  for (const [index, field] of fields.entries()) {
    const own = fieldProblem(field);
    const label = fieldLabel(field, index);
    if (own) return `Field ${label}: ${own}`;

    const { name, id } = (field as StoredFormField).control;

    if (id !== undefined) {
      if (htmlIds.has(id)) return `Field ${label}: The id is used twice.`;
      htmlIds.add(id);
    }

    const nameError = nameProblem(name, names);
    if (nameError) return `Field ${label}: ${nameError}`;
    names.add(name);
  }

  return undefined;
}
