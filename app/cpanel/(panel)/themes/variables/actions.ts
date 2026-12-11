"use server";

import { revalidatePath } from "next/cache";
import { cdnPurgeAllPages } from "NextPress/cdn/cdnTags";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import type { SaveOptionsState } from "NextPress/cpanel-components/options/types";
import { getSiteOption } from "NextPress/site-options/siteOptionsCache";
import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import type { ThemeVariables } from "NextPress/theme-variables/variableFields";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { readThemeVariables, storeThemeVariables } from "NextPress/theme-variables/themeVariables";

export async function saveThemeVariables(
  _previous: SaveOptionsState,
  formData: FormData,
): Promise<SaveOptionsState> {
  if (!(await canCurrentUserManageOptions())) return { error: "Not allowed." };

  const stored = await getSiteOption<ThemeVariables>(SiteOptionKeys.ThemeVariables, { colors: {}, typography: {} });
  const read = readThemeVariables(formData, nextpressRegistries.colors.fields(), stored.colors);
  if ("error" in read) return { error: read.error };

  try {
    await storeThemeVariables(read.value);
  } catch (error) {
    console.error("[nextpress] saveThemeVariables failed", error);
    return { error: "Could not save." };
  }

  revalidatePath("/", "layout");
  revalidatePath("/cpanel/themes/variables");
  await cdnPurgeAllPages();
  return { message: "Saved." };
}
