// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import SelectControl from "NextPress/components/input-controls/components/SelectControl";
import type { SelectControlConfig } from "NextPress/components/input-controls/types";

afterEach(cleanup);

const OPTIONS = [
  { value: "a", label: "A" },
  { value: "b", label: "B" },
];

function setup(config: Partial<SelectControlConfig> = {}) {
  const onChange = vi.fn();
  const { container } = render(
    <form>
      <SelectControl
        type="select"
        name="choice"
        options={OPTIONS}
        value={undefined}
        onChange={onChange}
        {...config}
      />
    </form>
  );
  return { onChange, form: container.querySelector("form")! };
}

test("posts its value under its name", () => {
  const { form } = setup({ value: "b" });

  expect(new FormData(form).get("choice")).toBe("b");
});

test("a multiple select posts every chosen value", () => {
  const { form } = setup({ multiple: true, value: ["a", "b"] });

  expect(new FormData(form).getAll("choice")).toEqual(["a", "b"]);
});

test("an unknown stored value shows as unavailable", () => {
  setup({ value: "gone" });

  expect(screen.getByRole("option", { name: "gone (unavailable)" })).toBeDefined();
});

test("a disabled select shows no unavailable entry", () => {
  setup({ value: "gone", disabled: true });

  expect(screen.queryByRole("option", { name: "gone (unavailable)" })).toBeNull();
});

test("the default is shown while the value is unset", () => {
  setup({ default: "a" });

  expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("a");
});

test("choosing the empty entry clears the value", () => {
  const { onChange } = setup({ value: "a" });

  fireEvent.change(screen.getByRole("combobox"), { target: { value: "" } });

  expect(onChange).toHaveBeenCalledWith(undefined);
});
