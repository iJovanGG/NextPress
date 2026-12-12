import { allowedTypeList } from "NextPress/media/uploadPolicy";
import { ALL_PAGE_TYPES } from "NextPress/registries/types/pageTypes";

// The term whose route a page's url hangs under (savePage checks it).
export const URL_PARENT_OPTION = "core:urlParentId";

// The page's main picture, a picked media file.
export const FEATURED_IMAGE_OPTION = "core:featuredImage";

// True keeps the page out of the CDN cache. The Advanced tab of the page settings sets it.
export const NO_CDN_CACHE_OPTION = "core:noCdnCache";

export const SEO_GROUP = "seo";

export const META_DESCRIPTION_OPTION = "core:metaDescription";
export const NO_INDEX_OPTION = "core:noIndex";
export const NO_FOLLOW_OPTION = "core:noFollow";

export const OG_TITLE_OPTION = "core:ogTitle";
export const OG_DESCRIPTION_OPTION = "core:ogDescription";
export const OG_IMAGE_OPTION = "core:ogImage";

export const TWITTER_CARD_OPTION = "core:twitterCard";
export const TWITTER_TITLE_OPTION = "core:twitterTitle";
export const TWITTER_DESCRIPTION_OPTION = "core:twitterDescription";
export const TWITTER_IMAGE_OPTION = "core:twitterImage";

export const DEFAULT_TWITTER_CARD = "summary_large_image";

export const IMAGE_MEDIA_TYPES = allowedTypeList().filter((type) => type.startsWith("image/"));

// The tabs every page type gets.
export const COMMON_PAGE_OPTION_GROUPS = [
  { name: SEO_GROUP, label: "SEO", pageType: ALL_PAGE_TYPES },
];

// The options every page type gets, declared by core.
export const COMMON_PAGE_OPTIONS = [
  { type: "hidden" as const, key: URL_PARENT_OPTION, pageType: ALL_PAGE_TYPES },
  { type: "hidden" as const, key: NO_CDN_CACHE_OPTION, pageType: ALL_PAGE_TYPES },
  {
    type: "filepicker" as const,
    key: FEATURED_IMAGE_OPTION,
    label: "Featured image",
    mediaTypes: IMAGE_MEDIA_TYPES,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "textarea" as const,
    key: META_DESCRIPTION_OPTION,
    label: "Meta description",
    description: "The text under the title in search results.",
    maxLength: 500,
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "boolean" as const,
    key: NO_INDEX_OPTION,
    label: "Hide from search engines",
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "boolean" as const,
    key: NO_FOLLOW_OPTION,
    label: "Do not follow links",
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "text" as const,
    key: OG_TITLE_OPTION,
    label: "Facebook title",
    description: "Leave empty to use the page title.",
    maxLength: 200,
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "textarea" as const,
    key: OG_DESCRIPTION_OPTION,
    label: "Facebook description",
    description: "Leave empty to use the meta description.",
    maxLength: 500,
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "filepicker" as const,
    key: OG_IMAGE_OPTION,
    label: "Facebook image",
    description: "Leave empty to use the featured image.",
    mediaTypes: IMAGE_MEDIA_TYPES,
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "select" as const,
    key: TWITTER_CARD_OPTION,
    label: "Twitter card",
    options: [
      { value: "summary_large_image", label: "Large image" },
      { value: "summary", label: "Small image" },
    ],
    default: DEFAULT_TWITTER_CARD,
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "text" as const,
    key: TWITTER_TITLE_OPTION,
    label: "Twitter title",
    description: "Leave empty to use the page title.",
    maxLength: 200,
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "textarea" as const,
    key: TWITTER_DESCRIPTION_OPTION,
    label: "Twitter description",
    description: "Leave empty to use the meta description.",
    maxLength: 500,
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
  {
    type: "filepicker" as const,
    key: TWITTER_IMAGE_OPTION,
    label: "Twitter image",
    description: "Leave empty to use the featured image.",
    mediaTypes: IMAGE_MEDIA_TYPES,
    group: SEO_GROUP,
    pageType: ALL_PAGE_TYPES,
  },
];
