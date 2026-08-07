import { beforeEach, expect, test, vi } from "vitest";

const getSiteOption = vi.fn();

vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  getSiteOption: (...args: unknown[]) => getSiteOption(...args),
}));

const { formatSiteDate, formatSiteDateTime, formatSiteTime } = await import("NextPress/site-options/siteDateFormat");

const MOMENT = new Date("2026-11-26T23:30:00Z");

function stored(values: Record<string, unknown>) {
  getSiteOption.mockImplementation(async (key: string) => values[key] ?? null);
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("with no option stored, the defaults apply", async () => {
  stored({});

  expect(await formatSiteDate(MOMENT)).toBe("26/11/2026");
  expect(await formatSiteTime(MOMENT)).toBe("23:30");
  expect(await formatSiteDateTime(MOMENT)).toBe("26/11/2026 23:30");
});

test("the three options set the date, the time and the zone", async () => {
  stored({ "site.dateFormat": "MMMM D, YYYY", "site.timeFormat": "h:mm A", "site.timeZone": "Asia/Tokyo" });

  expect(await formatSiteDateTime(MOMENT)).toBe("November 27, 2026 8:30 AM");
});

test("a stored value that is not valid falls back for that setting only", async () => {
  stored({ "site.dateFormat": "nonsense", "site.timeFormat": "h:mm A", "site.timeZone": "Not/AZone" });

  expect(await formatSiteDateTime(MOMENT)).toBe("26/11/2026 11:30 PM");
});

test("a value that is not a date gives empty text", async () => {
  stored({});

  expect(await formatSiteDateTime("not a date")).toBe("");
});
