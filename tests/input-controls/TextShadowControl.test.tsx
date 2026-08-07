// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import TextShadowControl from "NextPress/components/input-controls/components/TextShadowControl";
import type { TextShadowValue } from "NextPress/components/input-controls/types";

afterEach(cleanup);

function setup(value?: TextShadowValue) {
  const onChange = vi.fn();
  render(<TextShadowControl type="textshadow" name="textShadow" value={value} onChange={onChange} />);
  return onChange;
}

test("each part writes into one value", () => {
  const onChange = setup({ x: 1 });

  fireEvent.change(screen.getByLabelText("Blur"), { target: { value: "4" } });
  expect(onChange).toHaveBeenLastCalledWith({ x: 1, blur: 4 });

  cleanup();
  const onColor = setup({ x: 1 });
  fireEvent.change(screen.getByLabelText("Color"), { target: { value: "#ff0000" } });
  expect(onColor).toHaveBeenLastCalledWith({ x: 1, color: "#ff0000" });
});

test("a cleared part is removed", () => {
  const onChange = setup({ x: 1, y: 2 });

  fireEvent.change(screen.getByLabelText("Y"), { target: { value: "" } });

  expect(onChange).toHaveBeenCalledWith({ x: 1 });
});

test("clearing every part stores nothing", () => {
  const onChange = setup({ x: 1 });

  fireEvent.change(screen.getByLabelText("X"), { target: { value: "" } });

  expect(onChange).toHaveBeenCalledWith(undefined);
});
