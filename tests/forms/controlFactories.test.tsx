// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import ClassicNextpressForm from "NextPress/forms/client/ClassicNextpressForm";
import type { SubmitAction } from "NextPress/forms/client/NextpressForm";
import { booleanControl } from "NextPress/components/input-controls/factory/booleanControl";
import { fileuploadControl } from "NextPress/components/input-controls/factory/fileuploadControl";
import { hiddenControl } from "NextPress/components/input-controls/factory/hiddenControl";
import { numberControl } from "NextPress/components/input-controls/factory/numberControl";
import { selectControl } from "NextPress/components/input-controls/factory/selectControl";
import { storedControl } from "NextPress/components/input-controls/factory/storedControl";
import { storedFields } from "NextPress/forms/shared/storedFields";
import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { togglesControl } from "NextPress/components/input-controls/factory/togglesControl";
import { validateFields } from "NextPress/forms/shared/formChecks";
import type { FormField } from "NextPress/forms/shared/formTypes";

afterEach(cleanup);

const CITIES = [
  { value: "bg", label: "Beograd" },
  { value: "ns", label: "Novi Sad" },
];

test("a factory returns the settings with the type and the control parts", () => {
  const control = textControl({ name: "email", required: true, inputType: "email" });

  expect(control).toMatchObject({ type: "text", name: "email", required: true, inputType: "email" });
  expect(typeof control.validate).toBe("function");
  expect(typeof control.emptyValue).toBe("function");
  expect(control.component).toBeDefined();
});

test("TypeScript rejects a setting that does not belong to the control type", () => {
  // @ts-expect-error a text control has no options
  textControl({ name: "a", options: [] });
  // @ts-expect-error a number control has no inputType
  numberControl({ name: "a", inputType: "email" });
  // @ts-expect-error the handler of a number control gets a number
  numberControl({ name: "a", onChange: (value: string) => value });
  numberControl({ name: "a", onChange: (value: number | undefined) => void value });
});

test("validate gives the required message, the shape message and the rule message", () => {
  const email = textControl({ name: "email", required: true, inputType: "email" });

  expect(email.validate("")).toBe("This field is required.");
  expect(email.validate(5)).toBe("Must be text.");
  expect(email.validate("nope")).toBe("Must be an email address.");
  expect(email.validate("a@b.co")).toBeUndefined();
  expect(textControl({ name: "x" }).validate("")).toBeUndefined();
});

test("emptyValue is the value of an empty field", () => {
  expect(textControl({ name: "a" }).emptyValue()).toBe("");
  expect(numberControl({ name: "a" }).emptyValue()).toBeNull();
  expect(booleanControl({ name: "a" }).emptyValue()).toBe(false);
  expect(togglesControl({ name: "a", options: CITIES }).emptyValue()).toEqual([]);
  expect(selectControl({ name: "a", options: CITIES }).emptyValue()).toBe("");
  expect(selectControl({ name: "a", options: CITIES, multiple: true }).emptyValue()).toEqual([]);
  expect(hiddenControl({ name: "a" }).emptyValue()).toBe("");
});

test("a copy of a control with other options checks its own options", () => {
  const city = selectControl({ name: "city", options: CITIES });
  const copy = { ...city, options: [{ value: "nis", label: "Nis" }] };

  expect(city.validate("nis")).toBe("Not one of the allowed options");
  expect(copy.validate("nis")).toBeUndefined();
});

test("a file control checks the shape of its upload ids", () => {
  const files = fileuploadControl({
    name: "cv",
    required: true,
    fileTypes: ["application/pdf"],
    maxFileSize: 1000,
    uploadLocation: "cv",
    uploadValidTime: 60,
    multiple: false,
  });

  expect(files.validate([])).toBe("This field is required.");
  expect(files.validate("x")).toBe("Must be a list of upload ids.");
});

test("storedControl gives the same control as the factory call", () => {
  const stored = storedControl({ type: "number", name: "age", min: 18 });
  const made = numberControl({ name: "age", min: 18 });

  expect(stored.validate(5)).toBe(made.validate(5));
  expect(stored.validate(5)).toBe("Must be at least 18");
  expect(stored.component).toBe(made.component);
});

test("validateFields gives the same result for a factory field and a stored field", () => {
  const plain = storedFields([
    { label: "Name", control: { type: "text", name: "name", required: true } },
    { label: "Age", control: { type: "number", name: "age" } },
  ]);
  const made: FormField[] = [
    { label: "Name", control: textControl({ name: "name", required: true }) },
    { label: "Age", control: numberControl({ name: "age" }) },
  ];
  const data = { age: "x" };

  expect(validateFields({ fields: made }, data)).toEqual(validateFields({ fields: plain }, data));
  expect(validateFields({ fields: made }, { name: "Ann" }).values).toEqual({ name: "Ann", age: null });
});

test("NextpressForm renders a factory field, checks it and sends it", async () => {
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  const fields: FormField[] = [{ label: "Name", control: textControl({ name: "name", required: true }) }];
  render(<ClassicNextpressForm action={action} fields={fields} submitLabel="Send" />);

  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("This field is required.")).toBeTruthy();
  expect(action).not.toHaveBeenCalled();

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ann" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].values).toEqual({ name: "Ann" });
});
