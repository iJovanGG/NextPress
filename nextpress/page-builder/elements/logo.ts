import type { StyleField } from "NextPress/page-builder/element-settings/settingsTypes";
import type { CoreDataLoader } from "NextPress/page-builder/registry/types";
import type { PublicPickedMedia } from "NextPress/media/pickedMedia";
import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";

export const logoStyleSettings: StyleField[] = [
  { key: "logoMaxWidth", type: "length", label: "Max Width", cssVariable: "--np-logo-max-width", min: 0, max: 10000 },
  { key: "logoMaxHeight", type: "length", label: "Max Height", cssVariable: "--np-logo-max-height", min: 0, max: 10000 },
];

export interface LogoData {
  siteName: string;
  logo?: PublicPickedMedia;
  logoDark?: PublicPickedMedia;
}

// A stored option is not revalidated on read, so anything without a full size is no logo.
function pickedOrUndefined(raw: unknown): PublicPickedMedia | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const media = raw as PublicPickedMedia;
  return typeof media.sizes?.full?.key === "string" ? media : undefined;
}

// Imported here, not at the top: the database client throws at import without a connection string.
export const loadLogoData: CoreDataLoader = async (): Promise<LogoData> => {
  const { getSiteOption } = await import("NextPress/site-options/siteOptionsCache");
  const [siteName, logo, logoDark] = await Promise.all([
    getSiteOption<unknown>(SiteOptionKeys.SiteName, ""),
    getSiteOption<unknown>(SiteOptionKeys.SiteLogo, null),
    getSiteOption<unknown>(SiteOptionKeys.SiteLogoDark, null),
  ]);

  return {
    siteName: typeof siteName === "string" ? siteName : "",
    logo: pickedOrUndefined(logo),
    logoDark: pickedOrUndefined(logoDark),
  };
};
