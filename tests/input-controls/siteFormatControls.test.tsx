// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import DateControl from "NextPress/components/input-controls/components/DateControl";
import DateTimeControl from "NextPress/components/input-controls/components/DateTimeControl";
import TimeControl from "NextPress/components/input-controls/components/TimeControl";
import { SiteSettingsProvider } from "NextPress/site-options/SiteSettingsProvider";

afterEach(cleanup);

const SETTINGS = { dateFormat: "MMMM D, YYYY", timeFormat: "h:mm A", timeZone: "Asia/Tokyo" };

test("the date control shows the site format and keeps the plain value", () => {
  const { container } = render(
    <SiteSettingsProvider dateSettings={SETTINGS}>
      <DateControl type="date" name="day" value="2026-11-26" onChange={() => {}} />
    </SiteSettingsProvider>
  );

  expect(screen.getByDisplayValue("November 26, 2026")).toBeTruthy();
  expect((container.querySelector('input[type="date"]') as HTMLInputElement).value).toBe("2026-11-26");
});

test("the time control shows the site format and keeps the plain value", () => {
  const { container } = render(
    <SiteSettingsProvider dateSettings={SETTINGS}>
      <TimeControl type="time" name="at" value="14:30" onChange={() => {}} />
    </SiteSettingsProvider>
  );

  expect(screen.getByDisplayValue("2:30 PM")).toBeTruthy();
  expect((container.querySelector('input[type="time"]') as HTMLInputElement).value).toBe("14:30");
});

test("a picked value goes to onChange as the plain value", () => {
  const onChange = vi.fn();
  const { container } = render(<DateControl type="date" name="day" value={undefined} onChange={onChange} />);

  fireEvent.change(container.querySelector('input[type="date"]')!, { target: { value: "2026-01-05" } });

  expect(onChange).toHaveBeenCalledWith("2026-01-05");
});

test("a click on the text opens the picker", () => {
  const { container } = render(<DateControl type="date" name="day" value={undefined} onChange={() => {}} />);
  const picker = container.querySelector('input[type="date"]') as HTMLInputElement;
  picker.showPicker = vi.fn();

  fireEvent.click(screen.getByPlaceholderText("Select a date"));

  expect(picker.showPicker).toHaveBeenCalled();
});

test("without a value the control shows the placeholder", () => {
  render(<TimeControl type="time" name="at" value={undefined} onChange={() => {}} />);

  expect(screen.getByPlaceholderText("Select a time")).toBeTruthy();
});

test("the datetime control shows the site date and time formats and keeps the plain value", () => {
  const { container } = render(
    <SiteSettingsProvider dateSettings={SETTINGS}>
      <DateTimeControl type="datetime" name="start" value="2026-11-26T15:00" onChange={() => {}} />
    </SiteSettingsProvider>
  );
  const picker = container.querySelector('input[type="datetime-local"]') as HTMLInputElement;

  expect(screen.getByDisplayValue("November 26, 2026 3:00 PM")).toBeTruthy();
  expect(picker.value).toBe("2026-11-26T15:00");
  expect(picker.hasAttribute("min")).toBe(false);
  expect(picker.hasAttribute("max")).toBe(false);
});

test("the datetime control shows the default site formats", () => {
  render(<DateTimeControl type="datetime" name="start" value="2026-11-26T15:00" onChange={() => {}} />);

  expect(screen.getByDisplayValue("26/11/2026 15:00")).toBeTruthy();
});

test("a picked datetime goes to onChange as plain local text, and a click opens the picker", () => {
  const onChange = vi.fn();
  const { container } = render(<DateTimeControl type="datetime" name="start" value={undefined} onChange={onChange} />);
  const picker = container.querySelector('input[type="datetime-local"]') as HTMLInputElement;
  picker.showPicker = vi.fn();

  fireEvent.click(screen.getByPlaceholderText("Select a date and time"));
  fireEvent.change(picker, { target: { value: "2026-01-05T09:30" } });

  expect(picker.showPicker).toHaveBeenCalled();
  expect(onChange).toHaveBeenCalledWith("2026-01-05T09:30");
});
