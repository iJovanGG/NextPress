// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import LengthControl from "NextPress/components/input-controls/components/LengthControl";
import type { LengthValue } from "NextPress/components/input-controls/types";

afterEach(cleanup);

function setup(value?: LengthValue, allowAuto = false) {
  const onChange = vi.fn();
  render(
    <LengthControl
      type="length"
      name="width"
      value={value}
      allowAuto={allowAuto}
      onChange={onChange}
    />
  );
  return onChange;
}

const size = () => screen.getByLabelText("Size") as HTMLInputElement;
const unit = () => screen.getByLabelText("Unit") as HTMLSelectElement;

test("a typed size is stored with the first unit", () => {
  const onChange = setup();

  fireEvent.change(size(), { target: { value: "12" } });

  expect(onChange).toHaveBeenCalledWith({ size: 12, unit: "px" });
});

test("a new unit keeps the size", () => {
  const onChange = setup({ size: 50, unit: "px" });

  fireEvent.change(unit(), { target: { value: "vw" } });

  expect(onChange).toHaveBeenCalledWith({ size: 50, unit: "vw" });
});

test("a unit picked before a size stores nothing, and the size then uses it", () => {
  const onChange = setup();

  fireEvent.change(unit(), { target: { value: "%" } });
  expect(onChange).toHaveBeenLastCalledWith(undefined);

  fireEvent.change(size(), { target: { value: "30" } });
  expect(onChange).toHaveBeenLastCalledWith({ size: 30, unit: "%" });
});

test("a cleared size stores nothing", () => {
  const onChange = setup({ size: 10, unit: "em" });

  fireEvent.change(size(), { target: { value: "" } });

  expect(onChange).toHaveBeenCalledWith(undefined);
});

test("the units are px % em rem vw vh, and auto only when allowed", () => {
  setup();
  expect(Array.from(unit().options, (option) => option.value)).toEqual([
    "px", "%", "em", "rem", "vw", "vh",
  ]);

  cleanup();
  setup(undefined, true);
  expect(Array.from(unit().options, (option) => option.value)).toContain("auto");
});

test("auto is stored as the keyword and disables the size", () => {
  const onChange = setup(undefined, true);

  fireEvent.change(unit(), { target: { value: "auto" } });
  expect(onChange).toHaveBeenCalledWith("auto");

  cleanup();
  setup("auto", true);
  expect(size().disabled).toBe(true);
});
