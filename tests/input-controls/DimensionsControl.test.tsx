// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import DimensionsControl from "NextPress/components/input-controls/components/DimensionsControl";
import type { DimensionsValue } from "NextPress/components/input-controls/types";

// React Testing Library registers its own afterEach(cleanup) only when
// afterEach is a global, and this config does not set globals -- without this a
// second render in the file collides with the first.
afterEach(cleanup);

function setup(value?: DimensionsValue) {
  const onChange = vi.fn();
  render(
    <DimensionsControl
      type="dimensions"
      name="padding"
      value={value}
      onChange={onChange}
    />
  );
  return onChange;
}

function side(name: string): HTMLInputElement {
  return screen.getByLabelText(name) as HTMLInputElement;
}

test("linked by default, so one side writes all four", () => {
  const onChange = setup();

  fireEvent.change(side("top"), { target: { value: "10" } });

  expect(onChange).toHaveBeenCalledWith(
    expect.objectContaining({ top: 10, right: 10, bottom: 10, left: 10 })
  );
});

test("unlinked writes only the side that changed", () => {
  const onChange = setup({ linked: false, unit: "px" });

  fireEvent.change(side("left"), { target: { value: "4" } });

  const written = onChange.mock.calls[0][0];
  expect(written).toMatchObject({ left: 4 });
  expect(written.top).toBeUndefined();
  expect(written.right).toBeUndefined();
});

test("clearing the only set side stores nothing rather than an empty object", () => {
  const onChange = setup({ top: 10, right: 10, bottom: 10, left: 10, linked: true, unit: "px" });

  fireEvent.change(side("top"), { target: { value: "" } });

  expect(onChange).toHaveBeenCalledWith(undefined);
});

test("clearing the sides keeps a changed unit and link", () => {
  const onChange = setup({ top: 10, linked: false, unit: "em" });

  fireEvent.change(side("top"), { target: { value: "" } });

  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ linked: false, unit: "em", top: undefined }));
});

test("the control can only emit numbers", () => {
  const onChange = setup();

  fireEvent.change(side("top"), { target: { value: "abc" } });
  expect(onChange).not.toHaveBeenCalled();

  fireEvent.change(side("top"), { target: { value: "12" } });
  expect(onChange.mock.calls[0][0].top).toBe(12);
  expect(typeof onChange.mock.calls[0][0].top).toBe("number");
});

test("the link toggle is a switch reporting its state", () => {
  setup();

  expect(screen.getByRole("switch", { name: "Link values" })).toHaveProperty(
    "ariaChecked",
    "true"
  );
});

test("toggling the link writes the flag without rewriting the sides", () => {
  const onChange = setup({ top: 1, right: 2, linked: true, unit: "px" });

  fireEvent.click(screen.getByRole("switch", { name: "Link values" }));

  expect(onChange).toHaveBeenCalledWith(
    expect.objectContaining({ top: 1, right: 2, linked: false })
  );
});

test("the unit falls back to the first declared one", () => {
  setup();

  expect((screen.getByLabelText("Unit") as HTMLSelectElement).value).toBe("px");
});

test("changing the unit keeps the sides", () => {
  const onChange = setup({ top: 5, linked: false, unit: "px" });

  fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "rem" } });

  expect(onChange).toHaveBeenCalledWith(
    expect.objectContaining({ top: 5, unit: "rem" })
  );
});

test("an empty value renders empty boxes rather than zeros", () => {
  setup();

  for (const name of ["top", "right", "bottom", "left"]) {
    expect(side(name).value).toBe("");
  }
});

test("vw and vh are in the default units", () => {
  const onChange = setup({ top: 5, linked: false, unit: "px" });
  const units = screen.getByLabelText("Unit") as HTMLSelectElement;

  expect(Array.from(units.options, (option) => option.value)).toEqual([
    "px", "%", "em", "rem", "vw", "vh",
  ]);

  fireEvent.change(units, { target: { value: "vh" } });
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ unit: "vh" }));
});

test("the labels prop names the 4 inputs, and the value keeps the side keys", () => {
  const onChange = vi.fn();
  render(
    <DimensionsControl
      type="dimensions"
      name="borderRadius"
      value={{ linked: false, unit: "px" }}
      labels={["top left", "top right", "bottom right", "bottom left"]}
      onChange={onChange}
    />
  );

  expect(screen.getByText("bottom right")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("bottom right"), { target: { value: "6" } });
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ bottom: 6 }));
});

test("the default labels are top, right, bottom and left", () => {
  setup();

  expect(screen.getAllByText(/^(top|right|bottom|left)$/).map((label) => label.textContent)).toEqual([
    "top", "right", "bottom", "left",
  ]);
});
