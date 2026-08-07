import { deleteSiteOptions, updateSiteOptions } from "./siteOptionsCache";
import { readFormValue } from "NextPress/components/input-controls/formValues";
import { validateControlValue } from "NextPress/components/input-controls/validators";
import type { ControlDeclaration } from "NextPress/components/input-controls/types";
import type { SiteOptionPair } from "NextPress/db/queries/siteOptions";
import type { SaveOptionsState } from "NextPress/cpanel-components/options/types";

// The default `saveOptions` handler. Names come from the caller's field list,
// never from the submitted form, so a tampered post cannot write an option the
// page does not declare.
//
// A disabled field is shown but not editable, so it is not written. An empty
// value deletes the stored option, so the reader gets its fallback.
export async function saveOptionFields(
  fields: (ControlDeclaration & { label?: string })[],
  formData: FormData
): Promise<SaveOptionsState> {
  const writes: SiteOptionPair[] = [];
  const deletes: string[] = [];

  for (const field of fields) {
    if (field.disabled) continue;

    const value = readFormValue(field, formData);
    const error = validateControlValue(field, value);
    if (error) return { error: `${field.label ?? field.name}: ${error}` };

    if (value === undefined) deletes.push(field.name);
    else writes.push({ key: field.name, value });
  }

  try {
    await updateSiteOptions(writes);
    await deleteSiteOptions(deletes);
  } catch (error) {
    console.error("[nextpress] saveOptionFields failed", error);
    return { error: "Could not save." };
  }

  return { message: "Saved." };
}
