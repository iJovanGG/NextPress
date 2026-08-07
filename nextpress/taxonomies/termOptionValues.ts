import { validateControlValue } from "NextPress/components/input-controls/validators";
import { defaultValues, evaluateCondition } from "NextPress/page-builder/element-settings/settings";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import type {
  TermOptionDeclaration,
  TermOptionValues,
} from "NextPress/registries/types/taxonomies";

export class TermOptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TermOptionError";
  }
}

// A condition names other options, so the values are the stored ones over the
// defaults.
function isVisible(
  field: TermOptionDeclaration,
  declared: TermOptionDeclaration[],
  values: TermOptionValues
): boolean {
  return evaluateCondition(field.condition, { ...defaultValues(declared), ...values });
}

// The values an addon reads for a term: the taxonomy's declared options that
// their condition shows, over their defaults. Internal keys are left out
// because no option declares them, or declares them hidden.
export function termOptionValuesFor(taxonomyName: string, stored: TermOptionValues): TermOptionValues {
  return declaredOptionValues(nextpressRegistries.taxonomies.optionsFor(taxonomyName), stored);
}

// The same rules for any list of declarations.
export function declaredOptionValues(declared: TermOptionDeclaration[], stored: TermOptionValues): TermOptionValues {
  const values = { ...defaultValues(declared), ...stored };

  const options: TermOptionValues = {};
  for (const field of declared) {
    if (field.type === "hidden" || !isVisible(field, declared, stored)) continue;
    if (values[field.key] != null) options[field.key] = values[field.key];
  }

  return options;
}

// Merges submitted values into a term's stored ones.
export function mergeTermOptions(
  taxonomyName: string,
  stored: TermOptionValues,
  submitted: TermOptionValues | undefined
): TermOptionValues {
  if (submitted === undefined) return stored;

  return mergeDeclaredOptions(nextpressRegistries.taxonomies.optionsFor(taxonomyName), stored, submitted);
}

// An unchecked box counts as empty, unless the box is on by default: then the
// stored false keeps the default from coming back.
function isCleared(field: TermOptionDeclaration, value: unknown): boolean {
  if (value === null || value === undefined || value === "") return true;
  return value === false && field.default !== true;
}

// Keys come from the declarations, never from the payload. A cleared value removes
// its key. An option hidden by its condition is neither written nor validated, and a
// stored key with no declaration stays.
export function mergeDeclaredOptions(
  declared: TermOptionDeclaration[],
  stored: TermOptionValues,
  submitted: TermOptionValues
): TermOptionValues {
  // What the options hold if every submitted value is kept: a condition reads this.
  const candidate: TermOptionValues = { ...stored };
  for (const field of declared) {
    const value = submitted[field.key];
    if (value === undefined) continue;

    if (isCleared(field, value)) delete candidate[field.key];
    else candidate[field.key] = value;
  }

  const merged: TermOptionValues = { ...stored };
  for (const field of declared) {
    const value = submitted[field.key];
    if (value === undefined) continue;
    if (!isVisible(field, declared, candidate)) continue;

    if (isCleared(field, value)) {
      delete merged[field.key];
      continue;
    }

    const error = validateControlValue(field, value);
    if (error) throw new TermOptionError(`${field.label ?? field.key}: ${error}`);

    merged[field.key] = value;
  }

  return merged;
}
