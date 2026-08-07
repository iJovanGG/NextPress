import {
  defaultValues,
  evaluateCondition,
} from "NextPress/page-builder/element-settings/settings";
import type { SettingsValues } from "NextPress/page-builder/element-settings/settingsTypes";
import type {
  PageMeta,
  PageOptionDeclaration,
} from "NextPress/registries/types/pageTypes";

// A page option's condition and dependsOn name other options, in any tab, so
// the values are the stored values over the defaults.
export function pageOptionValues(
  fields: PageOptionDeclaration[],
  meta: PageMeta
): SettingsValues {
  return { ...defaultValues(fields), ...meta };
}

export function isPageOptionVisible(
  field: PageOptionDeclaration,
  fields: PageOptionDeclaration[],
  meta: PageMeta
): boolean {
  return evaluateCondition(field.condition, pageOptionValues(fields, meta));
}
