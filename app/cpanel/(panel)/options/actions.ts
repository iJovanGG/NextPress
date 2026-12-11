"use server";

import { revalidatePath } from "next/cache";
import { cdnPurgeAllPages } from "NextPress/cdn/cdnTags";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import { saveOptionFields } from "NextPress/site-options/saveOptionFields";
import type { SaveOptionsState } from "NextPress/cpanel-components/options/types";
import { BASE_SITE_OPTION_FIELDS } from "./defaultOptions";

export async function saveBasicOptions(
  _previous: SaveOptionsState,
  formData: FormData,
): Promise<SaveOptionsState> {
  // A server action is a public POST endpoint; the layout's guard does not
  // cover it. Was signed-in only, so any role could save site options.
  if (!(await canCurrentUserManageOptions())) return { error: "Not allowed." };

  const result = await saveOptionFields(BASE_SITE_OPTION_FIELDS, formData);
  if (result.error) return result;

  // The site name lives in the root layout, so revalidating only this page
  // would leave the public site stale.
  revalidatePath("/", "layout");
  revalidatePath("/cpanel/options");
  await cdnPurgeAllPages();
  return result;
}
