// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FormSettings from "NextPress/forms/client/builder/FormSettings";
import { DEFAULT_FORM_OPTIONS, type FormOptions } from "NextPress/forms/shared/formOptions";

// The controls import server modules that open the database at import.
vi.mock("NextPress/db/client", () => ({ db: {} }));
vi.mock("NextPress/authentication/auth", () => ({ auth: {} }));

afterEach(cleanup);

function settingsFor(options: FormOptions, onOptions = vi.fn()) {
  const values = { title: "Contact", name: "contact", submitLabel: "Send", options };
  return render(<FormSettings values={values} fields={[]} onChange={vi.fn()} onOptions={onOptions} botDetectionAvailable />);
}

function rateSwitch(container: HTMLElement): HTMLElement {
  const hidden = container.querySelector('input[name="rateLimit"]');
  return hidden?.previousElementSibling as HTMLElement;
}

function input(container: HTMLElement, name: string): HTMLInputElement {
  return container.querySelector(`input[name="${name}"]`) as HTMLInputElement;
}

const WITHOUT_LIMIT = (() => {
  const { rateLimit: _removed, ...saved } = DEFAULT_FORM_OPTIONS;
  return saved;
})();

test("a form saved without a limit shows the switch on, with 5 submissions every 10 minutes", () => {
  const { container } = settingsFor(WITHOUT_LIMIT);

  expect(rateSwitch(container).getAttribute("aria-checked")).toBe("true");
  expect(input(container, "rateLimitCount").value).toBe("5");
  expect(input(container, "rateLimitMinutes").value).toBe("10");
});

test("the inputs show the stored values", () => {
  const { container } = settingsFor({ ...DEFAULT_FORM_OPTIONS, rateLimit: { enabled: true, count: 3, minutes: 2 } });

  expect(input(container, "rateLimitCount").value).toBe("3");
  expect(input(container, "rateLimitMinutes").value).toBe("2");
});

test("the inputs take whole numbers from 1 upward", () => {
  const { container } = settingsFor(DEFAULT_FORM_OPTIONS);

  for (const name of ["rateLimitCount", "rateLimitMinutes"]) {
    expect(input(container, name).min).toBe("1");
    expect(input(container, name).step).toBe("1");
  }
});

test("a click on the switch turns the limit off and keeps the numbers", () => {
  const onOptions = vi.fn();
  const { container } = settingsFor({ ...DEFAULT_FORM_OPTIONS, rateLimit: { enabled: true, count: 3, minutes: 2 } }, onOptions);

  fireEvent.click(rateSwitch(container));

  expect(onOptions).toHaveBeenCalledWith({ rateLimit: { enabled: false, count: 3, minutes: 2 } });
});

test("a change of a number keeps the switch and the other number", () => {
  const onOptions = vi.fn();
  const { container } = settingsFor(DEFAULT_FORM_OPTIONS, onOptions);

  fireEvent.change(input(container, "rateLimitCount"), { target: { value: "8" } });
  fireEvent.change(input(container, "rateLimitMinutes"), { target: { value: "3" } });

  expect(onOptions).toHaveBeenNthCalledWith(1, { rateLimit: { enabled: true, count: 8, minutes: 10 } });
  expect(onOptions).toHaveBeenNthCalledWith(2, { rateLimit: { enabled: true, count: 5, minutes: 3 } });
});

test("a number below 1 becomes 1, and an empty input changes nothing", () => {
  const onOptions = vi.fn();
  const { container } = settingsFor(DEFAULT_FORM_OPTIONS, onOptions);

  fireEvent.change(input(container, "rateLimitCount"), { target: { value: "0" } });
  expect(onOptions).toHaveBeenCalledWith({ rateLimit: { enabled: true, count: 1, minutes: 10 } });

  onOptions.mockClear();
  fireEvent.change(input(container, "rateLimitCount"), { target: { value: "" } });
  expect(onOptions).not.toHaveBeenCalled();
});

test("with the switch off the inputs stay visible, disabled, with their values", () => {
  const { container } = settingsFor({ ...DEFAULT_FORM_OPTIONS, rateLimit: { enabled: false, count: 3, minutes: 2 } });

  expect(rateSwitch(container).getAttribute("aria-checked")).toBe("false");
  expect(input(container, "rateLimitCount").disabled).toBe(true);
  expect(input(container, "rateLimitCount").value).toBe("3");
  expect(input(container, "rateLimitMinutes").disabled).toBe(true);
  expect(input(container, "rateLimitMinutes").value).toBe("2");
});

test("the settings show for a custom form too", () => {
  const { container } = settingsFor({ ...DEFAULT_FORM_OPTIONS, type: "custom" });

  expect(rateSwitch(container)).toBeTruthy();
  expect(input(container, "rateLimitCount")).toBeTruthy();
});
