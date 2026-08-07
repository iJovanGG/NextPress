// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import GradientControl from "NextPress/components/input-controls/components/GradientControl";
import type { GradientValue } from "NextPress/components/input-controls/types";

afterEach(cleanup);

function setup(value?: GradientValue) {
  const onChange = vi.fn();
  render(<GradientControl type="gradient" name="backgroundGradient" value={value} onChange={onChange} />);
  return onChange;
}

test("each part writes into one value", () => {
  const onChange = setup({ from: "#000000" });

  fireEvent.change(screen.getByLabelText("Color 2"), { target: { value: "#ffffff" } });
  expect(onChange).toHaveBeenLastCalledWith({ from: "#000000", to: "#ffffff" });

  fireEvent.change(screen.getByLabelText("Angle"), { target: { value: "45" } });
  expect(onChange).toHaveBeenLastCalledWith({ from: "#000000", angle: 45 });
});

test("the type is linear or radial, and radial disables the angle", () => {
  const onChange = setup({ from: "#000000" });

  fireEvent.change(screen.getByLabelText("Type"), { target: { value: "radial" } });
  expect(onChange).toHaveBeenCalledWith({ from: "#000000", type: "radial" });

  cleanup();
  setup({ type: "radial" });
  expect((screen.getByLabelText("Angle") as HTMLInputElement).disabled).toBe(true);
});

test("clearing every part stores nothing", () => {
  const onChange = setup({ fromStop: 20 });

  fireEvent.change(screen.getByLabelText("Stop 1 %"), { target: { value: "" } });

  expect(onChange).toHaveBeenCalledWith(undefined);
});
