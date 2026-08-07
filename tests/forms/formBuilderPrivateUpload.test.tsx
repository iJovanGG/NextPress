// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FieldSettings from "NextPress/forms/client/builder/FieldSettings";
import type { FileUploadFormControl, StoredFormField } from "NextPress/forms/shared/formTypes";

// The controls import server modules that open the database at import.
vi.mock("NextPress/db/client", () => ({ db: {} }));
vi.mock("NextPress/authentication/auth", () => ({ auth: {} }));

afterEach(cleanup);

const FILE_CONTROL: FileUploadFormControl = {
  type: "fileupload",
  name: "cv",
  fileTypes: ["application/pdf"],
  maxFileSize: 1024 * 1024,
  uploadLocation: "forms/7",
  uploadValidTime: 3600,
  multiple: false,
};

function settingsFor(control: FileUploadFormControl, onControl = vi.fn()) {
  const field: StoredFormField = { label: "CV", sendInSubmit: true, control };
  return render(
    <FieldSettings
      field={field}
      nameError={undefined}
      onLabel={vi.fn()}
      onChange={vi.fn()}
      onControl={onControl}
      onOptions={vi.fn()}
    />
  );
}

function privateSwitch(container: HTMLElement): HTMLElement {
  const hidden = container.querySelector('input[name="private"]');
  return hidden?.previousElementSibling as HTMLElement;
}

test("the Private switch is off for a field that is not private", () => {
  const { container } = settingsFor(FILE_CONTROL);

  expect(privateSwitch(container).getAttribute("aria-checked")).toBe("false");
});

test("the Private switch is on for a private field", () => {
  const { container } = settingsFor({ ...FILE_CONTROL, private: true, uploadType: "form" });

  expect(privateSwitch(container).getAttribute("aria-checked")).toBe("true");
});

test("turning the switch on saves private with the upload type form", () => {
  const onControl = vi.fn();
  const { container } = settingsFor(FILE_CONTROL, onControl);

  fireEvent.click(privateSwitch(container));

  expect(onControl).toHaveBeenCalledWith({ private: true, uploadType: "form" });
});

test("turning the switch off removes private and the upload type", () => {
  const onControl = vi.fn();
  const { container } = settingsFor({ ...FILE_CONTROL, private: true, uploadType: "form" }, onControl);

  fireEvent.click(privateSwitch(container));

  expect(onControl).toHaveBeenCalledWith({ private: undefined, uploadType: undefined });
});

test("the settings show no input for the upload type", () => {
  const { container } = settingsFor({ ...FILE_CONTROL, private: true, uploadType: "form" });

  expect(container.querySelector('[name="uploadType"]')).toBeNull();
});
