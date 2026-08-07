// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test } from "vitest";
import { SiteSettingsProvider, useSiteDateFormat } from "NextPress/site-options/SiteSettingsProvider";
import { DATE_FORMAT_CHOICES, TIME_FORMAT_CHOICES, siteDateSettings } from "NextPress/helpers/siteDateFormat";

// 26 November 2026, 23:30 UTC.
const MOMENT = "2026-11-26T23:30:00Z";

function formattersFor(stored: Record<string, unknown>) {
  const settings = siteDateSettings(stored);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SiteSettingsProvider dateSettings={settings}>{children}</SiteSettingsProvider>
  );
  return renderHook(() => useSiteDateFormat(), { wrapper }).result.current;
}

test.each([
  ["DD/MM/YYYY", "26/11/2026"],
  ["MM/DD/YYYY", "11/26/2026"],
  ["YYYY-MM-DD", "2026-11-26"],
  ["DD.MM.YYYY", "26.11.2026"],
  ["D MMMM YYYY", "26 November 2026"],
  ["MMMM D, YYYY", "November 26, 2026"],
])("the date format %s gives %s", (dateFormat, expected) => {
  expect(formattersFor({ dateFormat }).formatSiteDate(MOMENT)).toBe(expected);
});

test("every date choice label is its own example text", () => {
  for (const choice of DATE_FORMAT_CHOICES) {
    expect(formattersFor({ dateFormat: choice.value }).formatSiteDate("2026-11-26T12:00:00Z")).toBe(choice.label);
  }
});

test("every time choice label is its own example text", () => {
  for (const choice of TIME_FORMAT_CHOICES) {
    expect(formattersFor({ timeFormat: choice.value }).formatSiteTime("2026-11-26T14:30:00Z")).toBe(choice.label);
  }
});

test("the time choices write midnight and noon right", () => {
  const twelveHour = formattersFor({ timeFormat: "h:mm A" });

  expect(twelveHour.formatSiteTime("2026-11-26T00:05:00Z")).toBe("12:05 AM");
  expect(twelveHour.formatSiteTime("2026-11-26T12:05:00Z")).toBe("12:05 PM");
  expect(formattersFor({}).formatSiteTime("2026-11-26T00:05:00Z")).toBe("00:05");
});

test("the time zone moves the date and the hour", () => {
  const tokyo = formattersFor({ timeZone: "Asia/Tokyo" });

  expect(tokyo.formatSiteDateTime(MOMENT)).toBe("27/11/2026 08:30");
});

test("a Date and a number work like a string", () => {
  const { formatSiteDate } = formattersFor({});

  expect(formatSiteDate(new Date(MOMENT))).toBe("26/11/2026");
  expect(formatSiteDate(Date.parse(MOMENT))).toBe("26/11/2026");
});

test("a value that is not a date gives empty text", () => {
  expect(formattersFor({}).formatSiteDateTime("nope")).toBe("");
});

test("a setting that is not valid falls back for that setting only", () => {
  const formatters = formattersFor({ dateFormat: "x", timeFormat: "h:mm A", timeZone: "Not/AZone" });

  expect(formatters.formatSiteDateTime(MOMENT)).toBe("26/11/2026 11:30 PM");
});

test("the local functions use the time zone of the browser", () => {
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const inBrowserZone = formattersFor({ timeZone: browserZone });
  const formatters = formattersFor({ timeZone: "Asia/Tokyo" });

  expect(formatters.formatToLocalDateTime(MOMENT)).toBe(inBrowserZone.formatSiteDateTime(MOMENT));
  expect(formatters.formatToLocalDate(MOMENT)).toBe(inBrowserZone.formatSiteDate(MOMENT));
  expect(formatters.formatToLocalTime(MOMENT)).toBe(inBrowserZone.formatSiteTime(MOMENT));
});

test("the functions stay the same between renders", () => {
  const settings = siteDateSettings({});
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SiteSettingsProvider dateSettings={settings}>{children}</SiteSettingsProvider>
  );
  const { result, rerender } = renderHook(() => useSiteDateFormat(), { wrapper });
  const first = result.current.formatToLocalDateTime;

  rerender();

  expect(result.current.formatToLocalDateTime).toBe(first);
});

test("with no provider the hook gives the defaults", () => {
  const { formatSiteDateTime } = renderHook(() => useSiteDateFormat()).result.current;

  expect(formatSiteDateTime(MOMENT)).toBe("26/11/2026 23:30");
});
