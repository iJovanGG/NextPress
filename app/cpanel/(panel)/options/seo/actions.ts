"use server";

import { revalidatePath } from "next/cache";
import { cdnPurgeAllPages } from "NextPress/cdn/cdnTags";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import { saveOptionFields } from "NextPress/site-options/saveOptionFields";
import type { SaveOptionsState } from "NextPress/cpanel-components/options/types";
import { SEO_SITE_OPTION_FIELDS } from "./defaultOptions";

export async function saveSeoOptions(
  _previous: SaveOptionsState,
  formData: FormData,
): Promise<SaveOptionsState> {
  if (!(await canCurrentUserManageOptions())) return { error: "Not allowed." };

  const result = await saveOptionFields(SEO_SITE_OPTION_FIELDS, formData);
  if (result.error) return result;

  // The locale sets <html lang> in the root layout.
  revalidatePath("/", "layout");
  revalidatePath("/cpanel/options/seo");
  await cdnPurgeAllPages();
  return result;
}
