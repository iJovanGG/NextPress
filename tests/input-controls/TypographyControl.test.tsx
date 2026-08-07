// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import TypographyControl from "NextPress/components/input-controls/components/TypographyControl";
import type { TypographyValue } from "NextPress/components/input-controls/types";

afterEach(cleanup);

function setup(value?: TypographyValue, inherited?: TypographyValue) {
  const onChange = vi.fn();
  render(<TypographyControl type="typography" name="typography" value={value} inherited={inherited} onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: /Typography/ }));
  return onChange;
}

test("a number is stored with the inherited unit that the row shows", () => {
  const onChange = setup(undefined, { fontSize: 2, fontSizeUnit: "em" });

  fireEvent.change(screen.getByLabelText("Font size"), { target: { value: "1.5" } });

  expect(onChange).toHaveBeenLastCalledWith({ fontSize: 1.5, fontSizeUnit: "em" });
});

test("a number keeps its own unit", () => {
  const onChange = setup({ fontSizeUnit: "rem" }, { fontSizeUnit: "em" });

  fireEvent.change(screen.getByLabelText("Font size"), { target: { value: "3" } });

  expect(onChange).toHaveBeenLastCalledWith({ fontSize: 3, fontSizeUnit: "rem" });
});

test("a number with no unit to inherit is stored in px", () => {
  const onChange = setup();

  fireEvent.change(screen.getByLabelText("Letter spacing"), { target: { value: "1" } });

  expect(onChange).toHaveBeenLastCalledWith({ letterSpacing: 1, letterSpacingUnit: "px" });
});

test("an excluded setting has no input, and the others stay", () => {
  render(<TypographyControl type="typography" name="typography" exclude={["lineClamp", "fontFamily"]} value={undefined} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Typography/ }));

  expect(screen.queryByLabelText("Line clamp")).toBeNull();
  expect(screen.queryByLabelText("Font family")).toBeNull();
  expect(screen.getByLabelText("Font size")).toBeTruthy();
});

test("the settings open in a window outside the control", () => {
  const { container } = render(<TypographyControl type="typography" name="typography" value={undefined} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Typography/ }));

  const window = screen.getByRole("dialog", { name: "Typography" });

  expect(container.contains(window)).toBe(false);
});

test("Escape and a click outside close the window", () => {
  setup();

  fireEvent.keyDown(screen.getByLabelText("Font size"), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /Typography/ }));
  fireEvent.mouseDown(document.body);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a click or a scroll inside the window keeps it open, and a scroll outside closes it", () => {
  setup();

  fireEvent.mouseDown(screen.getByLabelText("Font size"));
  fireEvent.scroll(screen.getByRole("dialog"));
  expect(screen.getByRole("dialog")).toBeTruthy();

  fireEvent.scroll(document);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a second click on the header closes the window", () => {
  setup();

  fireEvent.mouseDown(screen.getByRole("button", { name: /Typography/ }));
  fireEvent.click(screen.getByRole("button", { name: /Typography/ }));

  expect(screen.queryByRole("dialog")).toBeNull();
});
