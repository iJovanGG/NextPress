import type { Metadata } from "next";
import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { PickedMedia } from "NextPress/media/pickedMedia";
import type { PageMeta } from "NextPress/registries/types/pageTypes";
import type { SiteSettings } from "./siteSettings";
import { nonEmptyText } from "NextPress/helpers/text";
import {
  DEFAULT_TWITTER_CARD,
  FEATURED_IMAGE_OPTION,
  META_DESCRIPTION_OPTION,
  NO_FOLLOW_OPTION,
  NO_INDEX_OPTION,
  OG_DESCRIPTION_OPTION,
  OG_IMAGE_OPTION,
  OG_TITLE_OPTION,
  TWITTER_CARD_OPTION,
  TWITTER_DESCRIPTION_OPTION,
  TWITTER_IMAGE_OPTION,
  TWITTER_TITLE_OPTION,
} from "NextPress/page-types/commonPageOptions";

interface ShareImage {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
}

// The large size when the file has one, since the original can be many megabytes.
// The URL, width and height all come from that one size.
function shareImage(value: unknown): ShareImage | undefined {
  if (typeof value !== "object" || value === null) return undefined;

  const media = value as PickedMedia;
  const size = media.sizes.large ?? media.sizes.full;
  const alt = nonEmptyText(media.alt);

  return {
    url: new NextpressMedia(media).url("large"),
    ...(size.width !== undefined && { width: size.width }),
    ...(size.height !== undefined && { height: size.height }),
    ...(alt !== undefined && { alt }),
  };
}

// The home page and the root layout title: the site name, then the slogan.
function siteTitle(site: SiteSettings): string {
  return site.slogan ? `${site.siteName} | ${site.slogan}` : site.siteName;
}

export interface PageMetadataInput {
  // `shareTitle` is the title the Facebook and Twitter cards fall back to; it defaults to `title`.
  page: { title: string; shareTitle?: string };
  options: PageMeta;
  // The URL path the request was served at, "/" for the home page. No query.
  path: string;
  site: SiteSettings;
  isHome?: boolean;
  // Writes noindex whatever the page's own option says.
  forceNoIndex?: boolean;
}

// The head tags of a public page, from its record and its option values. A tag
// with no value is left out. An empty share title takes the page title, and an
// empty share description or image takes the meta description or featured image.
export function pageMetadata({
  page,
  options,
  path,
  site,
  isHome = false,
  forceNoIndex = false,
}: PageMetadataInput): Metadata {
  const url = site.siteUrl && `${site.siteUrl}${path}`;
  const noIndex = forceNoIndex || options[NO_INDEX_OPTION] === true;
  const noFollow = options[NO_FOLLOW_OPTION] === true;

  // An untitled page shows the site title, as the home page does.
  const showsSiteTitle = isHome || page.title === "";
  const cardTitle = showsSiteTitle ? siteTitle(site) : (page.shareTitle ?? page.title);
  const description =
    nonEmptyText(options[META_DESCRIPTION_OPTION]) ?? (isHome ? nonEmptyText(site.description) : undefined);

  const defaultImage = shareImage(options[FEATURED_IMAGE_OPTION]) ?? shareImage(site.defaultShareImage);
  const image = (key: string) => shareImage(options[key]) ?? defaultImage;

  const ogImage = image(OG_IMAGE_OPTION);
  const twitterImage = image(TWITTER_IMAGE_OPTION);
  const twitterHandle = nonEmptyText(site.twitterHandle);

  return {
    title: showsSiteTitle ? cardTitle : `${page.title} | ${site.siteName}`,
    description,
    alternates: url ? { canonical: url } : undefined,
    robots:
      noIndex || noFollow
        ? { ...(noIndex && { index: false }), ...(noFollow && { follow: false }) }
        : undefined,
    openGraph: {
      url,
      siteName: site.siteName,
      locale: site.locale.replace("-", "_"),
      title: nonEmptyText(options[OG_TITLE_OPTION]) ?? cardTitle,
      description: nonEmptyText(options[OG_DESCRIPTION_OPTION]) ?? description,
      images: ogImage ? [ogImage] : undefined,
    },
    twitter: {
      card: options[TWITTER_CARD_OPTION] === "summary" ? "summary" : DEFAULT_TWITTER_CARD,
      site: twitterHandle && `@${twitterHandle}`,
      title: nonEmptyText(options[TWITTER_TITLE_OPTION]) ?? cardTitle,
      description: nonEmptyText(options[TWITTER_DESCRIPTION_OPTION]) ?? description,
      images: twitterImage ? [twitterImage] : undefined,
    },
  };
}

// The head tags of the root layout. Every route without its own title shows them.
export function siteMetadata(site: SiteSettings): Metadata {
  return {
    title: siteTitle(site),
    description: nonEmptyText(site.description),
  };
}

// A special type that no page holds shows its default content, which stays out of the index.
export function defaultSpecialPageMetadata(label: string, site: SiteSettings): Metadata {
  return {
    title: `${label} | ${site.siteName}`,
    description: nonEmptyText(site.description),
    robots: { index: false },
  };
}
