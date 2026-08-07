// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import RadioControl from "NextPress/components/input-controls/components/RadioControl";
import type { RadioControlConfig } from "NextPress/components/input-controls/types";

afterEach(cleanup);

const OPTIONS = [
  { value: "", label: "/post/" },
  { value: "3", label: "/category/news/" },
];

function setup(config: Partial<RadioControlConfig> = {}) {
  const onChange = vi.fn();
  const { container } = render(
    <form>
      <RadioControl
        type="radio"
        name="parent"
        options={OPTIONS}
        value={undefined}
        onChange={onChange}
        {...config}
      />
    </form>
  );
  return { onChange, form: container.querySelector("form")! };
}

test("posts the chosen value under its name", () => {
  const { form } = setup({ value: "3" });

  expect(new FormData(form).get("parent")).toBe("3");
});

test("a click reports the option's value", () => {
  const { onChange } = setup({ value: "3" });

  fireEvent.click(screen.getByRole("radio", { name: "/post/" }));

  expect(onChange).toHaveBeenCalledWith("");
});

test("an unknown value shows as unavailable, except while disabled", () => {
  setup({ value: "9" });
  expect(screen.getByRole("radio", { name: "9 (unavailable)" })).toBeDefined();

  cleanup();
  setup({ value: "9", disabled: true });
  expect(screen.queryByRole("radio", { name: "9 (unavailable)" })).toBeNull();
});
