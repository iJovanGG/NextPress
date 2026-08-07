"use server";

import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import { purgeStylesheetCache } from "NextPress/page-builder/builder-stylesheets/builderStylesheetCache";

export type PurgeResult = { deleted: number } | { error: string };

export async function purgeBuilderStylesheetCache(): Promise<PurgeResult> {
  if (!(await canCurrentUserManageOptions())) return { error: "Not allowed." };
  return { deleted: await purgeStylesheetCache() };
}
