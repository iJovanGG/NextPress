// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import DateControl from "NextPress/components/input-controls/components/DateControl";
import TimeControl from "NextPress/components/input-controls/components/TimeControl";
import { validateControlValue } from "NextPress/components/input-controls/validators";

afterEach(cleanup);

describe("date control", () => {
  test("shows its value and posts it under its name", () => {
    const { container } = render(
      <form>
        <DateControl type="date" name="born" value="2026-11-19" onChange={() => {}} />
      </form>
    );

    expect(screen.getByDisplayValue("2026-11-19")).toBeTruthy();
    expect(new FormData(container.querySelector("form")!).get("born")).toBe("2026-11-19");
  });

  test("shows the default while the value is unset", () => {
    render(<DateControl type="date" name="d" default="2026-01-02" value={undefined} onChange={() => {}} />);

    expect(screen.getByDisplayValue("2026-01-02")).toBeTruthy();
  });

  test("reports a change as an ISO string and a cleared input as undefined", () => {
    const onChange = vi.fn();
    render(<DateControl type="date" name="d" value="2026-11-19" onChange={onChange} />);
    const input = screen.getByDisplayValue("2026-11-19");

    fireEvent.change(input, { target: { value: "2026-12-01" } });
    fireEvent.change(input, { target: { value: "" } });

    expect(onChange).toHaveBeenNthCalledWith(1, "2026-12-01");
    expect(onChange).toHaveBeenNthCalledWith(2, undefined);
  });

  test("puts min and max on the input", () => {
    const { container } = render(
      <DateControl type="date" name="d" min="2026-01-01" max="2026-12-31" value={undefined} onChange={() => {}} />
    );
    const input = container.querySelector('input[type="date"]')!;

    expect(input.getAttribute("min")).toBe("2026-01-01");
    expect(input.getAttribute("max")).toBe("2026-12-31");
  });
});

describe("time control", () => {
  test("shows its value and reports a change", () => {
    const onChange = vi.fn();
    const { container } = render(<TimeControl type="time" name="t" value="14:30" onChange={onChange} />);

    fireEvent.change(container.querySelector('input[type="time"]')!, { target: { value: "09:15" } });

    expect(onChange).toHaveBeenCalledWith("09:15");
  });

  test("reports a cleared input as undefined", () => {
    const onChange = vi.fn();
    const { container } = render(<TimeControl type="time" name="t" value="14:30" onChange={onChange} />);

    fireEvent.change(container.querySelector('input[type="time"]')!, { target: { value: "" } });

    expect(onChange).toHaveBeenCalledWith(undefined);
  });

  test("puts min and max on the input", () => {
    const { container } = render(
      <TimeControl type="time" name="t" min="08:00" max="18:00" value={undefined} onChange={() => {}} />
    );
    const input = container.querySelector('input[type="time"]')!;

    expect(input.getAttribute("min")).toBe("08:00");
    expect(input.getAttribute("max")).toBe("18:00");
  });
});

describe("date validator", () => {
  const date = { type: "date", min: "2026-01-01", max: "2026-12-31" } as const;

  test("accepts a real date in range", () => {
    expect(validateControlValue(date, "2026-11-19")).toBeUndefined();
  });

  test("rejects a string that is not an ISO date", () => {
    expect(validateControlValue(date, "19/11/2026")).toBeDefined();
    expect(validateControlValue(date, "2026-11-19; color:red")).toBeDefined();
  });

  test("rejects a date that does not exist", () => {
    expect(validateControlValue({ type: "date" }, "2026-02-30")).toBeDefined();
  });

  test("rejects a date outside the range", () => {
    expect(validateControlValue(date, "2025-12-31")).toBeDefined();
    expect(validateControlValue(date, "2027-01-01")).toBeDefined();
  });

  test("treats empty as unset", () => {
    expect(validateControlValue(date, "")).toBeUndefined();
  });
});

describe("time validator", () => {
  const time = { type: "time", min: "08:00", max: "18:00" } as const;

  test("accepts a time in range", () => {
    expect(validateControlValue(time, "14:30")).toBeUndefined();
  });

  test("rejects a string that is not HH:MM", () => {
    expect(validateControlValue(time, "2pm")).toBeDefined();
    expect(validateControlValue(time, "25:00")).toBeDefined();
    expect(validateControlValue(time, "12:60")).toBeDefined();
  });

  test("rejects a time outside the range", () => {
    expect(validateControlValue(time, "07:59")).toBeDefined();
    expect(validateControlValue(time, "18:01")).toBeDefined();
  });
});
