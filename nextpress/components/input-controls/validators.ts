import { repeaterItemTitle, type ControlType, type RepeaterSubField } from "./types";
import { validateAttributes, validateCss, validateSvg } from "./sourceValidators";
import {
  TYPOGRAPHY_UNITS,
  validateDimensions,
  validateFilePicker,
  validateGallery,
  validateIcon,
  validateLength,
  validateMultiSelect,
  validateSearchSelect,
  validateTypography,
} from "./objectValidators";
import {
  validateDate,
  validateDateTime,
  validateFileUpload,
  validateNumber,
  validateSelect,
  validateText,
  validateTextarea,
  validateTime,
  validateToggles,
} from "./basicValidators";

export { validateDate, validateDateTime, validateFileUpload, validateNumber, validateSelect, validateText, validateTextarea, validateTime, validateToggles };
export { validateFileChoices } from "./basicValidators";
export { validateAttributes, validateCss, validateSvg };
export { TYPOGRAPHY_UNITS, validateDimensions, validateFilePicker, validateGallery, validateIcon, validateLength, validateMultiSelect, validateSearchSelect, validateTypography };

// No "use client": savePage validates on the server, and a client module
// exports client references rather than values -- the call would be a no-op
// that typeof still reports as a function.
type RepeaterRules = {
  fields: RepeaterSubField[];
  itemTitle?: string;
  minItems?: number;
  maxItems?: number;
};

// Shape, limits, then each sub-field's own rule. An empty list bypasses
// minItems, the same as an empty value bypasses any other field's rule.
export function validateRepeater(field: RepeaterRules, value: unknown): string | undefined {
  if (!Array.isArray(value)) return "Must be a list";

  if (value.length > 0 && field.minItems !== undefined && value.length < field.minItems) {
    return `Must have at least ${field.minItems} items`;
  }
  if (field.maxItems !== undefined && value.length > field.maxItems) {
    return `Must have at most ${field.maxItems} items`;
  }

  const subFields = new Map(field.fields.map((subField) => [subField.key, subField]));

  for (const [index, item] of value.entries()) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      return "Must be a list of items";
    }

    for (const [key, itemValue] of Object.entries(item)) {
      const subField = subFields.get(key);
      if (!subField) return `"${key}" is not a declared sub-field`;

      const problem = validateControlValue(subField, itemValue);
      if (problem) {
        const title = repeaterItemTitle(field.itemTitle, item as Record<string, unknown>, index + 1);
        return `${title}: ${subField.label ?? subField.key}: ${problem}`;
      }
    }
  }

  return undefined;
}

// One entry per control type, so the panel and the save path cannot disagree
// about what a value must satisfy. Kept here rather than in registry.ts: that
// module pulls in the controls, and a "use client" import would reach a server
// action as a client reference instead of a function.
//
// A type with no entry accepts anything its control can produce: a toggle and a
// native colour input cannot be invalid, and richtext is constrained by its
// allow-list on save.
const VALIDATORS = {
  text: validateText,
  textarea: validateTextarea,
  html: validateTextarea,
  svg: validateSvg,
  css: validateCss,
  attributes: validateAttributes,
  number: validateNumber,
  date: validateDate,
  datetime: validateDateTime,
  time: validateTime,
  select: validateSelect,
  multiselect: validateMultiSelect,
  searchselect: validateSearchSelect,
  radio: validateSelect,
  toggles: validateToggles,
  dimensions: validateDimensions,
  length: validateLength,
  typography: validateTypography,
  filepicker: validateFilePicker,
  gallery: validateGallery,
  icon: validateIcon,
  fileupload: validateFileUpload,
  repeater: validateRepeater,
} satisfies Partial<Record<ControlType, unknown>>;

// An empty value is never an error -- clearing a field is allowed.
export function validateControlValue(
  field: { type: ControlType },
  value: unknown
): string | undefined {
  if (value === undefined || value === "") return undefined;

  const validate = (VALIDATORS as Record<string, unknown>)[field.type];
  if (typeof validate !== "function") return undefined;

  return (validate as (f: unknown, v: unknown) => string | undefined)(
    field,
    value
  );
}
