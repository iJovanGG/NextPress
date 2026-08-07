// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import BooleanControl from "NextPress/components/input-controls/components/BooleanControl";
import type { BooleanControlConfig } from "NextPress/components/input-controls/types";

afterEach(cleanup);

function control(config: Partial<BooleanControlConfig> = {}) {
  const props: BooleanControlConfig = { type: "boolean", name: "agree", value: false, onChange: vi.fn(), ...config };
  const result = render(<BooleanControl {...props} />);
  return { ...result, props };
}

test("without a display the control is a switch", () => {
  const { getByRole } = control();
  expect(getByRole("switch").getAttribute("aria-checked")).toBe("false");
});

test("the checkbox display is a native checkbox, and the hidden input sends the value when unchecked", () => {
  const { getByRole, container, props } = control({ display: "checkbox" });
  const checkbox = getByRole("checkbox") as HTMLInputElement;

  expect(checkbox.checked).toBe(false);
  expect(checkbox.name).toBe("");
  expect(container.querySelector<HTMLInputElement>('input[type="hidden"][name="agree"]')!.value).toBe("false");

  fireEvent.click(checkbox);
  expect(props.onChange).toHaveBeenCalledWith(true);
});
