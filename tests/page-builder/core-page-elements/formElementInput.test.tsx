// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FormElement from "NextPress/page-builder/elements/components/FormElement";
import type { DisplayedForm } from "NextPress/page-builder/elements/form";
import { DEFAULT_FORM_OPTIONS } from "NextPress/forms/shared/formOptions";

vi.mock("NextPress/forms/actions", () => ({ submitForm: async () => ({ ok: true }), prepareForm: async () => ({ ok: true, tickets: {} }) }));

afterEach(cleanup);

const FORM: DisplayedForm = {
  id: 1,
  options: DEFAULT_FORM_OPTIONS,
  submitLabel: "Send",
  fields: [{ label: "Your name", control: { type: "text", name: "name", default: "Ana" } }],
};

test("a visitor can clear a field that has a default", () => {
  render(<FormElement initialData={FORM} />);
  const input = screen.getByLabelText("Your name") as HTMLInputElement;

  fireEvent.change(input, { target: { value: "" } });
  fireEvent.blur(input);

  expect(input.value).toBe("");
});
