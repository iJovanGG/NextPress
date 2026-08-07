// The site's date format, time format and time zone, and the pure functions that
// turn a datetime into text with them. The server functions and the client hook
// both call these, so one value reads the same on both sides.

export interface DateFormatChoice {
  value: string;
  // The example text for 26 November 2026.
  label: string;
}

export const DATE_FORMAT_CHOICES: DateFormatChoice[] = [
  { value: "DD/MM/YYYY", label: "26/11/2026" },
  { value: "MM/DD/YYYY", label: "11/26/2026" },
  { value: "YYYY-MM-DD", label: "2026-11-26" },
  { value: "DD.MM.YYYY", label: "26.11.2026" },
  { value: "D MMMM YYYY", label: "26 November 2026" },
  { value: "MMMM D, YYYY", label: "November 26, 2026" },
];

export const TIME_FORMAT_CHOICES: DateFormatChoice[] = [
  { value: "HH:mm", label: "14:30" },
  { value: "h:mm A", label: "2:30 PM" },
];

export interface SiteDateSettings {
  dateFormat: string;
  timeFormat: string;
  timeZone: string;
}

export const DEFAULT_SITE_DATE_SETTINGS: SiteDateSettings = {
  dateFormat: "DD/MM/YYYY",
  timeFormat: "HH:mm",
  timeZone: "UTC",
};

export type DateInput = Date | string | number;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function choiceOr(choices: DateFormatChoice[], value: unknown, fallback: string): string {
  const found = choices.find((choice) => choice.value === value);
  return found ? found.value : fallback;
}

// Each setting that is not valid falls back alone.
export function siteDateSettings(stored: Partial<Record<keyof SiteDateSettings, unknown>>): SiteDateSettings {
  const { timeZone } = stored;
  return {
    dateFormat: choiceOr(DATE_FORMAT_CHOICES, stored.dateFormat, DEFAULT_SITE_DATE_SETTINGS.dateFormat),
    timeFormat: choiceOr(TIME_FORMAT_CHOICES, stored.timeFormat, DEFAULT_SITE_DATE_SETTINGS.timeFormat),
    timeZone: typeof timeZone === "string" && isTimeZone(timeZone) ? timeZone : DEFAULT_SITE_DATE_SETTINGS.timeZone,
  };
}

// Built once for each zone: constructing an Intl formatter is the expensive part.
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const known = formatters.get(timeZone);
  if (known) return known;

  const created = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  formatters.set(timeZone, created);
  return created;
}

interface Parts {
  year: string;
  month: number;
  day: number;
  hour: number;
  minute: string;
}

// Undefined for a value that is not a date: these render into prose, and no
// caller can fix a bad value where it is shown.
function partsOf(value: DateInput, timeZone: string): Parts | undefined {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;

  const found: Record<string, string> = {};
  for (const part of formatterFor(timeZone).formatToParts(date)) found[part.type] = part.value;
  return {
    year: found.year,
    month: Number(found.month),
    day: Number(found.day),
    hour: Number(found.hour),
    minute: found.minute,
  };
}

const pad = (number: number) => String(number).padStart(2, "0");

function dateText(format: string, parts: Parts): string {
  if (format === "MM/DD/YYYY") return `${pad(parts.month)}/${pad(parts.day)}/${parts.year}`;
  if (format === "YYYY-MM-DD") return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
  if (format === "DD.MM.YYYY") return `${pad(parts.day)}.${pad(parts.month)}.${parts.year}`;
  if (format === "D MMMM YYYY") return `${parts.day} ${MONTH_NAMES[parts.month - 1]} ${parts.year}`;
  if (format === "MMMM D, YYYY") return `${MONTH_NAMES[parts.month - 1]} ${parts.day}, ${parts.year}`;
  return `${pad(parts.day)}/${pad(parts.month)}/${parts.year}`;
}

function timeText(format: string, parts: Parts): string {
  if (format !== "h:mm A") return `${pad(parts.hour)}:${parts.minute}`;

  const hour = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  return `${hour}:${parts.minute} ${parts.hour < 12 ? "AM" : "PM"}`;
}

// The zone of the browser. On the server it is not known, so the site zone shows.
export function browserTimeZone(settings: SiteDateSettings): string {
  if (typeof window === "undefined") return settings.timeZone;
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// Each shows in the zone of the settings, or in `timeZone` when it is given.
export function formatDateWith(settings: SiteDateSettings, value: DateInput, timeZone = settings.timeZone): string {
  const parts = partsOf(value, timeZone);
  return parts ? dateText(settings.dateFormat, parts) : "";
}

export function formatTimeWith(settings: SiteDateSettings, value: DateInput, timeZone = settings.timeZone): string {
  const parts = partsOf(value, timeZone);
  return parts ? timeText(settings.timeFormat, parts) : "";
}

export function formatDateTimeWith(settings: SiteDateSettings, value: DateInput, timeZone = settings.timeZone): string {
  const parts = partsOf(value, timeZone);
  return parts ? `${dateText(settings.dateFormat, parts)} ${timeText(settings.timeFormat, parts)}` : "";
}

// A plain date such as "2026-11-26" has no instant, so it shows as it is in UTC.
export function formatPlainDate(settings: SiteDateSettings, value: string): string {
  return formatDateWith({ ...settings, timeZone: "UTC" }, `${value}T00:00:00Z`);
}

// A plain time such as "14:30" has no date or zone.
export function formatPlainTime(settings: SiteDateSettings, value: string): string {
  return formatTimeWith({ ...settings, timeZone: "UTC" }, `1970-01-01T${value}Z`);
}

// Plain local text such as "2026-11-26T15:00" has no instant, so it shows as it is.
export function formatPlainDateTime(settings: SiteDateSettings, value: string): string {
  return formatDateTimeWith({ ...settings, timeZone: "UTC" }, `${value}:00Z`);
}

// The local clock of a zone at one instant, read as if it were UTC.
function localClockAt(instant: number, timeZone: string): number | undefined {
  const parts = partsOf(instant, timeZone);
  if (!parts) return undefined;
  return Date.UTC(Number(parts.year), parts.month - 1, parts.day, parts.hour, Number(parts.minute));
}

const DAY = 24 * 60 * 60 * 1000;

// The offset of the zone, in milliseconds, at one instant.
function offsetAt(instant: number, timeZone: string): number {
  return (localClockAt(instant, timeZone) ?? instant) - instant;
}

// The UTC instant, as ISO text with "Z", of plain local text such as "2026-11-26T15:00" in a zone.
// It is undefined for a time the zone skips. A time that happens twice gives the earlier instant.
export function localTextToUtc(text: string, timeZone: string): string | undefined {
  if (!isTimeZone(timeZone)) return undefined;

  const wanted = new Date(`${text}:00Z`).getTime();
  if (Number.isNaN(wanted)) return undefined;

  // The offsets a day before and a day after hold every offset that can apply near the time.
  const offsets = [offsetAt(wanted - DAY, timeZone), offsetAt(wanted + DAY, timeZone)];
  const candidates = offsets.map((offset) => wanted - offset);
  const instants = candidates.filter((instant) => localClockAt(instant, timeZone) === wanted);
  if (instants.length === 0) return undefined;

  return new Date(Math.min(...instants)).toISOString();
}
