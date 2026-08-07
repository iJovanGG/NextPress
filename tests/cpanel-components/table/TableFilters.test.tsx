// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { FilterField } from "NextPress/cpanel-components/table/filterTypes";
import TableFilters from "NextPress/cpanel-components/table/TableFilters";

// The committed value arrives from the URL, which the box deliberately lags
// behind, so what is asserted is when a keystroke reaches onChange and when the
// URL is allowed to overwrite what is being typed.

// RTL registers its own afterEach(cleanup) only when afterEach is a global, and
// this config does not set globals.
afterEach(cleanup);

const SEARCH: FilterField = { key: "search", type: "text", label: "Search" };

const STATUS: FilterField = {
  key: "status",
  type: "select",
  label: "Status",
  options: [{ value: "draft", label: "Draft" }],
};

function setup(fields: FilterField[], values: Record<string, string> = {}) {
  const onChange = vi.fn();
  const view = render(
    <TableFilters fields={fields} values={values} onChange={onChange} />
  );
  return { onChange, rerender: view.rerender };
}

function box(): HTMLInputElement {
  return screen.getByLabelText("Search") as HTMLInputElement;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("typing does not write the URL until it stops", () => {
  const { onChange } = setup([SEARCH]);

  fireEvent.change(box(), { target: { value: "ada" } });

  act(() => void vi.advanceTimersByTime(299));
  expect(onChange).not.toHaveBeenCalled();

  act(() => void vi.advanceTimersByTime(1));
  expect(onChange).toHaveBeenCalledWith("search", "ada");
});

test("Enter commits without waiting -- it says the typing is finished", () => {
  const { onChange } = setup([SEARCH]);

  fireEvent.change(box(), { target: { value: "ada" } });
  fireEvent.keyDown(box(), { key: "Enter" });

  expect(onChange).toHaveBeenCalledWith("search", "ada");
});

test("a keystroke during the wait restarts it rather than committing twice", () => {
  const { onChange } = setup([SEARCH]);

  fireEvent.change(box(), { target: { value: "ad" } });
  act(() => void vi.advanceTimersByTime(200));
  fireEvent.change(box(), { target: { value: "ada" } });
  act(() => void vi.advanceTimersByTime(200));

  expect(onChange).not.toHaveBeenCalled();

  act(() => void vi.advanceTimersByTime(100));
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenCalledWith("search", "ada");
});

// The subtlest behaviour here: without the pending ref, the parent re-rendering
// with the old URL value would revert the box mid-keystroke.
test("the URL echoing back an earlier value mid-keystroke does not revert the box", () => {
  const { rerender } = setup([SEARCH], { search: "" });

  fireEvent.change(box(), { target: { value: "ada" } });

  rerender(
    <TableFilters fields={[SEARCH]} values={{ search: "ad" }} onChange={vi.fn()} />
  );

  expect(box().value).toBe("ada");
});

test("a value changed from elsewhere while nothing is pending does follow the URL", () => {
  const { rerender } = setup([SEARCH], { search: "ada" });

  expect(box().value).toBe("ada");

  rerender(
    <TableFilters
      fields={[SEARCH]}
      values={{ search: "grace" }}
      onChange={vi.fn()}
    />
  );

  expect(box().value).toBe("grace");
});

test("a new onCommit closure does not restart the running timer", () => {
  const { rerender } = setup([SEARCH], { search: "" });
  const later = vi.fn();

  fireEvent.change(box(), { target: { value: "ada" } });
  act(() => void vi.advanceTimersByTime(200));

  // The parent passes a fresh closure on every render; the timer must survive it.
  rerender(
    <TableFilters fields={[SEARCH]} values={{ search: "" }} onChange={later} />
  );

  act(() => void vi.advanceTimersByTime(100));
  expect(later).toHaveBeenCalledWith("search", "ada");
});

test("a select filter commits immediately, since there is nothing to debounce", () => {
  const { onChange } = setup([STATUS]);

  fireEvent.change(screen.getByLabelText("Status"), {
    target: { value: "draft" },
  });

  expect(onChange).toHaveBeenCalledWith("status", "draft");
});

const TITLE: FilterField = { key: "search", type: "text", label: "Search", minLength: 3 };

test("a text under the minimum shows a warning and writes no search", () => {
  const { onChange } = setup([TITLE]);

  fireEvent.change(box(), { target: { value: "ad" } });
  act(() => void vi.advanceTimersByTime(300));

  expect(screen.getByRole("status").textContent).toBe("Type at least 3 characters to search.");
  expect(onChange).not.toHaveBeenCalled();
});

test("shortening a committed search clears it and keeps the warning", () => {
  const { onChange } = setup([TITLE], { search: "ada" });

  fireEvent.change(box(), { target: { value: "ad" } });
  act(() => void vi.advanceTimersByTime(300));

  expect(onChange).toHaveBeenCalledWith("search", "");
  expect(screen.getByRole("status")).toBeTruthy();
});

test("a text of the minimum length commits and shows no warning", () => {
  const { onChange } = setup([TITLE]);

  fireEvent.change(box(), { target: { value: "ada" } });
  act(() => void vi.advanceTimersByTime(300));

  expect(onChange).toHaveBeenCalledWith("search", "ada");
  expect(screen.queryByRole("status")).toBeNull();
});
