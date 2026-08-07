import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import { IMAGE_MEDIA_TYPES } from "NextPress/page-types/commonPageOptions";
import type { OptionFieldDeclaration } from "NextPress/cpanel-components/options/types";

// The fields this page owns. Shared by the page (to read values) and the action
// (to decide what may be written), so the two cannot disagree.
export const SEO_SITE_OPTION_FIELDS = [
  {
    type: "textarea",
    name: SiteOptionKeys.SiteDescription,
    default: "",
    label: "Site description",
    description:
      "Shown in search results for the home page and the page-not-found page. A page's own meta description wins on the home page.",
    maxLength: 320,
    rows: 3,
  },
  {
    type: "filepicker",
    name: SiteOptionKeys.DefaultShareImage,
    default: undefined,
    label: "Default share image",
    description:
      "Shown when a page is shared and the page has no image of its own and no featured image.",
    mediaTypes: IMAGE_MEDIA_TYPES,
  },
  {
    type: "text",
    name: SiteOptionKeys.SiteLocale,
    default: "en-US",
    label: "Site locale",
    description: "The language and region of the site, for example <strong>en-US</strong>.",
    placeholder: "en-US",
    regex: "^[a-z]{2,3}-[A-Z]{2}$",
  },
  {
    type: "text",
    name: SiteOptionKeys.TwitterHandle,
    default: "",
    label: "Twitter handle",
    description: "The account of the site, with or without <strong>@</strong>. Leave empty to write no tag.",
    placeholder: "@example",
    regex: "^@?[A-Za-z0-9_]{1,15}$",
  },
] satisfies OptionFieldDeclaration[];
