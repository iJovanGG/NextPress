import type { PageMeta } from "NextPress/registries/types/pageTypes";
import { validateControlValue } from "NextPress/components/input-controls/validators";
import { isPageOptionVisible, pageOptionValues } from "./pageOptionConditions";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// Its own class so savePage can show it rather than logging an unexpected
// failure, as PublishRuleError is.
export class PageOptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PageOptionError";
  }
}

// The values an addon reads from the request context: the type's declared
// options that their condition shows, over their defaults. Internal keys are
// left out because no option declares them, or declares them hidden.
export function pageOptionsFor(typeName: string, meta: PageMeta): PageMeta {
  const { ungrouped, groups } = nextpressRegistries.pageTypes.optionsFor(typeName);
  const declared = [...ungrouped, ...groups.flatMap((group) => group.fields)];
  const values = pageOptionValues(declared, meta);

  const options: PageMeta = {};
  for (const field of declared) {
    if (field.type === "hidden" || !isPageOptionVisible(field, declared, meta)) continue;
    // Null is a cleared value, such as a removed image.
    if (values[field.key] != null) options[field.key] = values[field.key];
  }

  return options;
}

// Merges submitted option values into a page's stored meta.
//
// Keys come from the declarations, never from the payload: a server action is a
// public endpoint, so an undeclared key is dropped rather than written. Dropped
// silently rather than rejected, because an addon's deactivation would
// otherwise make every later save of its pages fail -- and stored values it no
// longer declares are left untouched, so reactivation restores them.
//
// An option hidden by its condition is neither written nor validated, and its
// stored value stays.
export function mergePageOptions(
  typeName: string,
  stored: PageMeta,
  submitted: PageMeta | undefined
): PageMeta {
  if (submitted === undefined) return stored;

  const { ungrouped, groups } = nextpressRegistries.pageTypes.optionsFor(typeName);
  const declared = [...ungrouped, ...groups.flatMap((group) => group.fields)];

  // The values the conditions are evaluated on: what the page will hold if
  // every submitted value is kept.
  const candidate: PageMeta = { ...stored };
  for (const field of declared) {
    const value = submitted[field.key];
    if (value !== undefined) candidate[field.key] = value;
  }

  const merged: PageMeta = { ...stored };

  for (const field of declared) {
    const value = submitted[field.key];
    if (value === undefined) continue;
    if (!isPageOptionVisible(field, declared, candidate)) continue;

    // Null clears the field: the modal sends it in place of undefined, which
    // would be skipped above.
    const error = value === null ? undefined : validateControlValue(field, value);
    if (error) throw new PageOptionError(`${field.label ?? field.key}: ${error}`);

    merged[field.key] = value;
  }

  return merged;
}
