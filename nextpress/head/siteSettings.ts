import type { PickedMedia } from "NextPress/media/pickedMedia";
import { getSiteOption } from "NextPress/site-options/siteOptionsCache";
import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import { siteUrl } from "./siteUrl";
import { nonEmptyText } from "NextPress/helpers/text";

export const DEFAULT_SITE_NAME = "NextPress";
export const DEFAULT_SITE_LOCALE = "en-US";

// What the head needs from the site, read once per request by getSiteSettings.
export interface SiteSettings {
  // Undefined when the server has no DOMAIN_URL.
  siteUrl?: string;
  siteName: string;
  slogan: string;
  description: string;
  defaultShareImage?: PickedMedia;
  // A language and a region, such as "en-US".
  locale: string;
  // Without the "@"; empty when not set.
  twitterHandle: string;
}

export async function getSiteSettings(): Promise<SiteSettings> {
  const [siteName, slogan, description, shareImage, locale, handle] = await Promise.all([
    getSiteOption<unknown>(SiteOptionKeys.SiteName, null),
    getSiteOption<unknown>(SiteOptionKeys.SiteSlogan, null),
    getSiteOption<unknown>(SiteOptionKeys.SiteDescription, null),
    getSiteOption<unknown>(SiteOptionKeys.DefaultShareImage, null),
    getSiteOption<unknown>(SiteOptionKeys.SiteLocale, null),
    getSiteOption<unknown>(SiteOptionKeys.TwitterHandle, null),
  ]);

  return {
    siteUrl: siteUrl(),
    siteName: nonEmptyText(siteName) ?? DEFAULT_SITE_NAME,
    slogan: nonEmptyText(slogan) ?? "",
    description: nonEmptyText(description) ?? "",
    defaultShareImage:
      typeof shareImage === "object" && shareImage !== null ? (shareImage as PickedMedia) : undefined,
    locale: nonEmptyText(locale) ?? DEFAULT_SITE_LOCALE,
    twitterHandle: (nonEmptyText(handle) ?? "").replace(/^@/, ""),
  };
}
