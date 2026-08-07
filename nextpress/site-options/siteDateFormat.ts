import { getSiteOption } from "./siteOptionsCache";
import { SiteOptionKeys } from "./siteOptionKeys";
import {
  formatDateTimeWith,
  formatDateWith,
  formatTimeWith,
  siteDateSettings,
  type DateInput,
  type SiteDateSettings,
} from "NextPress/helpers/siteDateFormat";

export async function getSiteDateSettings(): Promise<SiteDateSettings> {
  const [dateFormat, timeFormat, timeZone] = await Promise.all([
    getSiteOption<unknown>(SiteOptionKeys.DateFormat, null),
    getSiteOption<unknown>(SiteOptionKeys.TimeFormat, null),
    getSiteOption<unknown>(SiteOptionKeys.TimeZone, null),
  ]);
  return siteDateSettings({ dateFormat, timeFormat, timeZone });
}

// The server does not know the visitor's time zone, so these have no local-time form.
export async function formatSiteDate(value: DateInput): Promise<string> {
  return formatDateWith(await getSiteDateSettings(), value);
}

export async function formatSiteTime(value: DateInput): Promise<string> {
  return formatTimeWith(await getSiteDateSettings(), value);
}

export async function formatSiteDateTime(value: DateInput): Promise<string> {
  return formatDateTimeWith(await getSiteDateSettings(), value);
}
