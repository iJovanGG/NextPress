import { datetimeControl } from "NextPress/components/input-controls/factory/datetimeControl";
import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { expect, test } from "vitest";
import { validateFields } from "NextPress/forms/shared/formChecks";
import type { FormField } from "NextPress/forms/shared/formTypes";

function datetimeField(name: string, required = false): FormField {
  return { label: name, control: datetimeControl({ name, ...(required ? { required } : {}) }) };
}

const textField: FormField = { label: "who", control: textControl({ name: "who" }) };

function check(fields: FormField[], data: unknown, timeZone?: unknown) {
  return validateFields({ fields }, data, { timeZone });
}

test("without a zone option, as in the browser, a datetime value stays local text", () => {
  const result = validateFields({ fields: [datetimeField("start")] }, { start: "2026-11-26T15:00" });

  expect(result).toEqual({ values: { start: "2026-11-26T15:00" }, fieldErrors: {} });
});

test("a datetime value becomes the UTC instant of the local time in the zone", () => {
  const berlin = check([datetimeField("start")], { start: "2026-11-26T15:00" }, "Europe/Berlin");
  const newYork = check([datetimeField("start")], { start: "2026-07-01T09:30" }, "America/New_York");

  expect(berlin.fieldErrors).toEqual({});
  expect(berlin.values.start).toBe("2026-11-26T14:00:00.000Z");
  expect(newYork.values.start).toBe("2026-07-01T13:30:00.000Z");
});

test("other fields keep their values", () => {
  const result = check([datetimeField("start"), textField], { start: "2026-11-26T15:00", who: "Ann" }, "UTC");

  expect(result.values).toEqual({ start: "2026-11-26T15:00:00.000Z", who: "Ann" });
});

test("a missing or invalid zone refuses each datetime field", () => {
  const fields = [datetimeField("start"), datetimeField("end"), textField];
  const data = { start: "2026-11-26T15:00", end: "2026-11-26T16:00", who: "Ann" };

  for (const zone of [undefined, "", "Mars/Base", 42]) {
    expect(Object.keys(check(fields, data, zone).fieldErrors).sort()).toEqual(["end", "start"]);
  }
});

test("a form with no datetime field ignores the zone", () => {
  const result = check([textField], { who: "Ann" }, undefined);

  expect(result).toEqual({ values: { who: "Ann" }, fieldErrors: {} });
});

test("a local time that does not exist is refused", () => {
  const result = check([datetimeField("start")], { start: "2026-03-29T02:30" }, "Europe/Berlin");

  expect(result.fieldErrors).toEqual({ start: "That time does not exist in your time zone." });
});

test("a local time that happens twice gives the earlier instant", () => {
  const result = check([datetimeField("start")], { start: "2026-10-25T02:30" }, "Europe/Berlin");

  expect(result.values.start).toBe("2026-10-25T00:30:00.000Z");
});

test("an empty required value is refused and an empty optional value is exempt", () => {
  const required = check([datetimeField("start", true)], { start: "" }, "UTC");
  const optional = check([datetimeField("start")], { start: "" }, undefined);

  expect(required.fieldErrors).toEqual({ start: "This field is required." });
  expect(optional.fieldErrors).toEqual({});
  expect(optional.values.start).toBe("");
});

test("text that is not a local date and time is refused", () => {
  const result = check([datetimeField("start")], { start: "tomorrow" }, "UTC");

  expect(result.fieldErrors).toEqual({ start: "Must be a date and time as YYYY-MM-DDTHH:MM" });
});

test("a month or day that does not exist gives a field error and never throws", () => {
  for (const text of ["2026-13-01T10:00", "2026-00-10T10:00", "2026-02-30T10:00"]) {
    const result = check([datetimeField("start")], { start: text }, "UTC");

    expect(result.fieldErrors).toEqual({ start: "Must be a date and time as YYYY-MM-DDTHH:MM" });
  }
});
