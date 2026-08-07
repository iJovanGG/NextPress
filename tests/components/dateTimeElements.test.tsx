// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { SiteSettingsProvider } from "NextPress/site-options/SiteSettingsProvider";
import { LocalDateTime, SiteDate, SiteDateTime, SiteTime } from "NextPress/components/DateTimeElements";
import { siteDateSettings } from "NextPress/helpers/siteDateFormat";

const SETTINGS = siteDateSettings({ dateFormat: "D MMMM YYYY", timeFormat: "h:mm A", timeZone: "UTC" });

function renderInSite(element: ReactNode) {
  return render(<SiteSettingsProvider dateSettings={SETTINGS}>{element}</SiteSettingsProvider>).container;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("SiteDate shows a plain date in the site date format", () => {
  const time = renderInSite(<SiteDate value="2026-11-26" />).querySelector("time");

  expect(time?.textContent).toBe("26 November 2026");
  expect(time?.dateTime).toBe("2026-11-26");
});

test("SiteTime shows a plain time in the site time format", () => {
  expect(renderInSite(<SiteTime value="14:30" />).textContent).toBe("2:30 PM");
});

test("SiteDateTime shows an instant in the site time zone", () => {
  expect(renderInSite(<SiteDateTime value="2026-11-26T23:30:00Z" />).textContent).toBe("26 November 2026 11:30 PM");
});

test("SiteDateTime and LocalDateTime show nothing for a value that is not a date", () => {
  const container = renderInSite(
    <>
      <SiteDateTime value="hello" />
      <LocalDateTime value="hello" />
    </>
  );

  expect(container.textContent).toBe("");
  expect(container.querySelector("time[datetime]")).toBeNull();
});

test("LocalDateTime shows an instant in the browser time zone after mount", () => {
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "Asia/Tokyo" } as Intl.ResolvedDateTimeFormatOptions);

  const time = renderInSite(<LocalDateTime value="2026-11-26T23:30:00Z" />).querySelector("time");

  expect(time?.textContent).toBe("27 November 2026 8:30 AM");
  expect(time?.title).toBe("Local time (Asia/Tokyo)");
});
