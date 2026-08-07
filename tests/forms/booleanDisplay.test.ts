import { expect, test } from "vitest";
import { fieldsProblem } from "NextPress/forms/server/validateFields";

const checkbox = (display: unknown) => [
  { label: "Agree", sendInSubmit: true, control: { type: "boolean", name: "agree", default: false, display } },
];

test("a boolean field may be shown as a switch or a checkbox", () => {
  expect(fieldsProblem(checkbox("switch"))).toBeUndefined();
  expect(fieldsProblem(checkbox("checkbox"))).toBeUndefined();
});

test("an unknown display is refused", () => {
  expect(fieldsProblem(checkbox("radio"))).toContain("The display is not known.");
});
