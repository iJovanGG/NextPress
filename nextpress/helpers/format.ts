// Display formatting shared by the admin UI and, through the exports barrel, by
// addons. Every formatter here pins a locale and a timezone: the server renders
// the first page, so anything derived from the runtime's defaults would differ
// from the browser and hydration would fail on every row.

const LOCALE = "en-GB";
const TIME_ZONE = "UTC";

// Built once each: constructing an Intl formatter is the expensive part, and a
// table calls these per row.
const DATE_ONLY = new Intl.DateTimeFormat(LOCALE, {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: TIME_ZONE,
});

// Day and month spelled out, for prose rather than a table column.
const DATE_MEDIUM = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: "medium",
  timeZone: TIME_ZONE,
});

// No day: for a span a date would over-state, such as when someone joined.
const MONTH_YEAR = new Intl.DateTimeFormat(LOCALE, {
  month: "long",
  year: "numeric",
  timeZone: TIME_ZONE,
});

const DATE_TIME = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: TIME_ZONE,
});

const DATE_TIME_LONG = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: TIME_ZONE,
});

// Accepts a string because a date crossing a server action arrives serialised.
function toDate(value: Date | string | number): Date {
  return value instanceof Date ? value : new Date(value);
}

// Empty rather than "Invalid Date": these render into prose, and an unparseable
// value is a data problem no caller can fix at the point of display.
function format(
  formatter: Intl.DateTimeFormat,
  value: Date | string | number
): string {
  const date = toDate(value);
  return Number.isNaN(date.getTime()) ? "" : formatter.format(date);
}

export function formatDate(value: Date | string | number): string {
  return format(DATE_ONLY, value);
}

export function formatDateMedium(value: Date | string | number): string {
  return format(DATE_MEDIUM, value);
}

export function formatMonthYear(value: Date | string | number): string {
  return format(MONTH_YEAR, value);
}

export function formatDateTime(value: Date | string | number): string {
  return format(DATE_TIME, value);
}

export function formatDateTimeLong(value: Date | string | number): string {
  return format(DATE_TIME_LONG, value);
}

// Binary-agnostic on purpose: these are display sizes, so 1 KB reads as 1024
// bytes the way a file manager shows it.
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
