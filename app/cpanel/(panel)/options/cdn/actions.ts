"use server";

import { requestCdnPurgeEverything } from "NextPress/cdn/cdnTags";
import { cdnPurgeSettings, missingCdnPurgeEnv, purgeIntervalSeconds } from "NextPress/cdn/cdnPurgeConfig";
import { deleteAllRouteCdnTags } from "NextPress/db/queries/routeCdnTags";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";

export type PurgeEverythingResult = { queuedWithinSeconds: number } | { error: string };

export async function purgeCdnEverything(): Promise<PurgeEverythingResult> {
  if (!(await canCurrentUserManageOptions())) return { error: "Not allowed." };

  const missing = missingCdnPurgeEnv();
  if (missing.length > 0) return { error: `The CDN purge is off. Set ${missing.join(", ")}.` };

  // Cloudflare keeps no copy after the purge, so the rows would describe pages that are gone.
  await deleteAllRouteCdnTags();
  await requestCdnPurgeEverything();

  const settings = cdnPurgeSettings();
  return { queuedWithinSeconds: settings.delaySeconds + purgeIntervalSeconds(settings.requestsPerMinute) };
}
