import { getMenu, getSiteOption } from "nextpress/exports";
import type { NextpressMenuItem, PublicPickedMedia } from "nextpress/exports";

export interface HeaderData {
  siteName: string;
  siteSlogan: string;
  logo?: PublicPickedMedia;
  logoDark?: PublicPickedMedia;
  menu: NextpressMenuItem[];
}

// A stored option is not revalidated on read, so anything without a full size is no logo.
function pickedOrUndefined(raw: unknown): PublicPickedMedia | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const media = raw as PublicPickedMedia;
  return typeof media.sizes?.full?.key === "string" ? media : undefined;
}

export async function loadHeader(): Promise<HeaderData> {
  const [siteName, siteSlogan, logo, logoDark, menu] = await Promise.all([
    getSiteOption("site.name", ""),
    getSiteOption("site.slogan", ""),
    getSiteOption<unknown>("site.logo", null),
    getSiteOption<unknown>("site.logoDark", null),
    getMenu("primary"),
  ]);

  return {
    siteName,
    siteSlogan,
    logo: pickedOrUndefined(logo),
    logoDark: pickedOrUndefined(logoDark),
    menu,
  };
}
