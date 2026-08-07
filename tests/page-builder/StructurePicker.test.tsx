// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import StructurePicker from "NextPress/page-builder/components/StructurePicker";

afterEach(cleanup);

function setup() {
  const onType = vi.fn();
  const onPick = vi.fn();
  const onClose = vi.fn();
  render(<StructurePicker onType={onType} onPick={onPick} onClose={onClose} />);
  return { onType, onPick, onClose };
}

test("the picker first shows the 2 layout types and no structures", () => {
  setup();

  expect(screen.getByRole("button", { name: "Flexbox" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Grid" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "50 / 50" })).toBeNull();
  expect(screen.queryByRole("group", { name: "Layout" })).toBeNull();
});

test("a type click shows the toggle with that type pressed and its structures", () => {
  setup();

  fireEvent.click(screen.getByRole("button", { name: "Flexbox" }));

  const toggle = screen.getByRole("group", { name: "Layout" });
  expect(toggle.querySelector('[aria-pressed="true"]')?.getAttribute("aria-label")).toBe("Flexbox");
  expect(screen.getAllByRole("button", { name: /^(1|\d+( \/ \d+)+|2 rows)$/ }).map((button) => button.getAttribute("aria-label"))).toEqual([
    "1",
    "50 / 50",
    "33 / 33 / 33",
    "25 / 25 / 25 / 25",
    "33 / 66",
    "66 / 33",
    "25 / 50 / 25",
    "2 rows",
  ]);
});

test("the toggle changes the type", () => {
  const { onType } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Flexbox" }));

  fireEvent.click(screen.getByRole("button", { name: "Grid" }));

  expect(onType.mock.calls).toEqual([["flex"], ["grid"]]);
  expect(screen.queryByRole("button", { name: "50 / 50" })).toBeNull();
  expect(screen.getAllByRole("button", { name: /×/ }).map((button) => button.getAttribute("aria-label"))).toEqual([
    "2 × 1",
    "3 × 1",
    "4 × 1",
    "2 × 2",
    "3 × 2",
    "4 × 2",
  ]);
});

test("a structure click calls back with that structure", () => {
  const { onPick } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Grid" }));

  fireEvent.click(screen.getByRole("button", { name: "3 × 2" }));

  expect(onPick).toHaveBeenCalledTimes(1);
  expect(onPick.mock.calls[0][0]).toMatchObject({ label: "3 × 2", layout: "grid" });
});

test("the close button closes the picker", () => {
  const { onClose, onPick } = setup();

  fireEvent.click(screen.getByRole("button", { name: "Close" }));

  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onPick).not.toHaveBeenCalled();
});
