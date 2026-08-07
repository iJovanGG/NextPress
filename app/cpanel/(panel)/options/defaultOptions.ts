import { SiteOptionKeys } from "NextPress/site-options/siteOptionKeys";
import { IMAGE_MEDIA_TYPES } from "NextPress/page-types/commonPageOptions";
import {
  DATE_FORMAT_CHOICES,
  DEFAULT_SITE_DATE_SETTINGS,
  TIME_FORMAT_CHOICES,
} from "NextPress/helpers/siteDateFormat";
import type { OptionFieldDeclaration } from "NextPress/cpanel-components/options/types";

// UTC first: the runtime's list does not include it.
const TIME_ZONE_OPTIONS = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((zone) => zone !== "UTC")].map(
  (zone) => ({ value: zone, label: zone })
);

// The fields this page owns. Shared by the page (to read values) and the action
// (to decide what may be written), so the two cannot disagree.
export const BASE_SITE_OPTION_FIELDS = [
  {
    type: "text",
    name: SiteOptionKeys.SiteName,
    default: "NextPress",
    label: "Site name",
    description: "Shown in the browser tab and anywhere the site is titled.",
    placeholder: "NextPress",
  },
  {
    type: "text",
    name: SiteOptionKeys.SiteSlogan,
    default: "",
    label: "Slogan",
    description: "A short tagline. Leave empty to show <strong>no slogan</strong>.",
    placeholder: "Just another NextPress site",
  },
  {
    type: "filepicker",
    name: SiteOptionKeys.SiteLogo,
    default: undefined,
    label: "Logo",
    description: "Shown by the Logo element.",
    mediaTypes: IMAGE_MEDIA_TYPES,
  },
  {
    type: "filepicker",
    name: SiteOptionKeys.SiteLogoDark,
    default: undefined,
    label: "Logo dark",
    description: "Shown by the Logo element in dark mode. Leave empty to show the logo.",
    mediaTypes: IMAGE_MEDIA_TYPES,
  },
  {
    type: "text",
    name: SiteOptionKeys.MailFrom,
    default: "",
    label: "Mail sender",
    description: "The From address of every mail the site sends. Leave empty and <strong>no mail is sent</strong>.",
    placeholder: "NextPress <no-reply@example.com>",
  },
  {
    type: "select",
    name: SiteOptionKeys.DateFormat,
    default: DEFAULT_SITE_DATE_SETTINGS.dateFormat,
    label: "Date format",
    description: "How the site shows a date.",
    options: DATE_FORMAT_CHOICES,
  },
  {
    type: "select",
    name: SiteOptionKeys.TimeFormat,
    default: DEFAULT_SITE_DATE_SETTINGS.timeFormat,
    label: "Time format",
    description: "How the site shows a time.",
    options: TIME_FORMAT_CHOICES,
  },
  {
    type: "select",
    name: SiteOptionKeys.TimeZone,
    default: DEFAULT_SITE_DATE_SETTINGS.timeZone,
    label: "Time zone",
    description: "The time zone of the site. Every date and time on the site shows in this zone.",
    options: TIME_ZONE_OPTIONS,
  },
] satisfies OptionFieldDeclaration[];
