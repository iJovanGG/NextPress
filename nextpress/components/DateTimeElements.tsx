"use client";

import { useSyncExternalStore } from "react";
import { browserTimeZone, formatPlainDate, formatPlainTime, type DateInput } from "NextPress/helpers/siteDateFormat";
import { useSiteDateFormat, useSiteDateSettings } from "NextPress/site-options/SiteSettingsProvider";

const noSubscription = () => () => {};

// Undefined for a value that is not a date, because toISOString throws on it.
function isoText(value: DateInput): string | undefined {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

// A plain date such as "2026-11-26", in the date format of the site.
export function SiteDate({ value, className }: { value: string; className?: string }) {
  const settings = useSiteDateSettings();
  return (
    <time dateTime={value} className={className}>
      {formatPlainDate(settings, value)}
    </time>
  );
}

// A plain time such as "14:30", in the time format of the site.
export function SiteTime({ value, className }: { value: string; className?: string }) {
  const settings = useSiteDateSettings();
  return (
    <time dateTime={value} className={className}>
      {formatPlainTime(settings, value)}
    </time>
  );
}

function SiteDateTimeText({ value }: { value: DateInput }) {
  const { formatSiteDateTime } = useSiteDateFormat();
  return formatSiteDateTime(value);
}

// An instant in the time zone of the site: the same text on the server and in the browser.
export function SiteDateTime({ value, className }: { value: DateInput; className?: string }) {
  return (
    <time dateTime={isoText(value)} className={className}>
      <SiteDateTimeText value={value} />
    </time>
  );
}

function LocalDateTimeText({ value }: { value: DateInput }) {
  const { formatToLocalDateTime } = useSiteDateFormat();
  return formatToLocalDateTime(value);
}

// The site time first, so the server render and the first browser render agree. Then the browser time zone.
export function LocalDateTime({ value, className }: { value: DateInput; className?: string }) {
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  const settings = useSiteDateSettings();
  const title = mounted ? `Local time (${browserTimeZone(settings)})` : undefined;

  return (
    <time dateTime={isoText(value)} title={title} className={className}>
      {mounted ? <LocalDateTimeText value={value} /> : <SiteDateTimeText value={value} />}
    </time>
  );
}
