// @vitest-environment jsdom

import { textControl } from "NextPress/components/input-controls/factory/textControl";
import type { ControlSettings } from "NextPress/components/input-controls/factory/defineControl";
import { fileuploadControl } from "NextPress/components/input-controls/factory/fileuploadControl";
import { hiddenControl } from "NextPress/components/input-controls/factory/hiddenControl";
import { selectControl } from "NextPress/components/input-controls/factory/selectControl";
import { togglesControl } from "NextPress/components/input-controls/factory/togglesControl";
import { createRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import FieldView from "NextPress/forms/client/FieldView";
import ClassicNextpressForm from "NextPress/forms/client/ClassicNextpressForm";
import type { PrepareAction, SubmitAction } from "NextPress/forms/client/NextpressForm";
import type { ControlHandle, FormHandle } from "NextPress/forms/shared/formHandles";
import type { FormField } from "NextPress/forms/shared/formTypes";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function textField(name: string, extra: Partial<ControlSettings<"text">> = {}): FormField {
  return { label: name, control: textControl({ name, default: "", ...extra }) };
}

function input(name: string): HTMLInputElement {
  return screen.getByLabelText(new RegExp(name), { selector: "input, select, textarea" }) as HTMLInputElement;
}

function type(name: string, value: string) {
  fireEvent.change(input(name), { target: { value } });
}

function renderForm(
  fields: FormField[],
  extra: { prepare?: PrepareAction; initialValues?: Record<string, unknown>; sendAgain?: boolean } = {}
) {
  const ref = createRef<FormHandle>();
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  render(<ClassicNextpressForm ref={ref} action={action} fields={fields} submitLabel="Send" {...extra} />);
  return { ref, action };
}

// Handler parameters

test("a handler gets the new value, the handle of its control and the handle of the form", () => {
  const onChange = vi.fn();
  renderForm([textField("a", { onChange })]);

  type("a", "hello");

  expect(onChange).toHaveBeenCalledTimes(1);
  const [value, control, form] = onChange.mock.calls[0];
  expect(value).toBe("hello");
  expect((control as ControlHandle).config.name).toBe("a");
  expect((form as FormHandle).getControl("a").getValue()).toBe("hello");
});

test("a handler can set the value of another control", () => {
  const fields = [
    textField("a", { onChange: (value: string | undefined, _control: ControlHandle, form: FormHandle) => form.getControl("b").setValue(`${value}!`) }),
    textField("b"),
  ];
  renderForm(fields);

  type("a", "hi");

  expect(input("b").value).toBe("hi!");
});

test("setValue never runs the handler of the control that it sets", () => {
  const onB = vi.fn();
  const fields = [
    textField("a", { onChange: (_value: string | undefined, _control: ControlHandle, form: FormHandle) => form.getControl("b").setValue("x") }),
    textField("b", { onChange: onB }),
  ];
  renderForm(fields);

  type("a", "hi");

  expect(onB).not.toHaveBeenCalled();
});

test("getValue returns the new value right after setValue in the same handler", () => {
  const seen: unknown[] = [];
  const fields = [
    textField("a", {
      onChange: (_value: string | undefined, _control: ControlHandle, form: FormHandle) => {
        form.getControl("b").setValue("now");
        seen.push(form.getControl("b").getValue());
      },
    }),
    textField("b"),
  ];
  renderForm(fields);

  type("a", "hi");

  expect(seen).toEqual(["now"]);
});

test("setValue runs the check of the field, as for user input", () => {
  const fields = [textField("a", { inputType: "email" }), textField("b")];
  const { ref } = renderForm(fields);

  act(() => ref.current!.getControl("a").setValue("nope"));

  expect(screen.getByText("Must be an email address.")).toBeTruthy();
});

test("a control handle shows the config of its field, read only", () => {
  const { ref } = renderForm([textField("a", { placeholder: "Your name" })]);

  const config = ref.current!.getControl("a").config;

  expect(config.type).toBe("text");
  expect((config as { placeholder?: string }).placeholder).toBe("Your name");
});

// The form handle through a ref

test("getControl throws an error that names an unknown field", () => {
  const { ref } = renderForm([textField("a")]);

  expect(() => ref.current!.getControl("cty")).toThrow(/cty/);
});

test("a setValue through the ref shows the value and runs no handler", () => {
  const onChange = vi.fn();
  const { ref } = renderForm([textField("a", { onChange })]);

  act(() => ref.current!.getControl("a").setValue("from outside"));

  expect(input("a").value).toBe("from outside");
  expect(onChange).not.toHaveBeenCalled();
});

test("the value that setValue sets goes in the payload", async () => {
  const { ref, action } = renderForm([textField("a")]);

  act(() => ref.current!.getControl("a").setValue("sent"));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  });

  expect(action.mock.calls[0][0].values).toEqual({ a: "sent" });
});

// Files

test("a handler replaces the chosen file of its own field, and runs once", () => {
  const cropped = new File(["small"], "cropped.pdf", { type: "application/pdf" });
  const onChange = vi.fn((_files: File[] | undefined, control: ControlHandle) => {
    control.setValue([cropped]);
  });
  const fileField: FormField = {
    label: "CV",
    control: fileuploadControl({ name: "cv",
      fileTypes: ["application/pdf"],
      maxFileSize: 1024 * 1024,
      uploadLocation: "forms/3",
      uploadValidTime: 1800,
      multiple: true,
      maxFiles: 2,
      onChange }),
  };
  renderForm([fileField], { prepare: vi.fn<PrepareAction>() });

  const original = new File(["big"], "big.pdf", { type: "application/pdf" });
  fireEvent.change(screen.getByLabelText(/CV/), { target: { files: [original] } });

  expect(onChange).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/cropped\.pdf/)).toBeTruthy();
  expect(screen.queryByText(/big\.pdf/)).toBeNull();
});

// Dev errors

function sendButton(): HTMLElement {
  return screen.getByRole("button", { name: "Send" });
}

async function send() {
  await act(async () => {
    fireEvent.click(sendButton());
  });
}

function withHandler(name: string, onChange: unknown, extra: Record<string, unknown> = {}): FormField {
  return textField(name, { onChange, ...extra } as Partial<ControlSettings<"text">>);
}

function takenName(): FormField {
  return withHandler("name", (value: string | undefined, control: ControlHandle) => {
    if (value === "taken") control.setError("This name is taken.");
  });
}

test("setError shows the message under the control, and it blocks Send", async () => {
  const { action } = renderForm([takenName()]);

  type("name", "taken");
  await send();

  expect(screen.getByText("This name is taken.")).toBeTruthy();
  expect(action).not.toHaveBeenCalled();
});

test("the next change of the control removes the error", () => {
  renderForm([takenName()]);

  type("name", "taken");
  type("name", "free");

  expect(screen.queryByText("This name is taken.")).toBeNull();
});

test("clearError removes the error", () => {
  const { ref } = renderForm([textField("name")]);

  act(() => ref.current!.getControl("name").setError("Wrong."));
  act(() => ref.current!.getControl("name").clearError());

  expect(screen.queryByText("Wrong.")).toBeNull();
});

test("send again removes the error", async () => {
  const { ref } = renderForm([textField("name")], { sendAgain: true });

  await send();
  act(() => ref.current!.getControl("name").setError("Wrong."));
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));

  expect(screen.queryByText("Wrong.")).toBeNull();
});

test("an error on a hidden field shows at the top of the form with the field name", async () => {
  const hidden: FormField = { control: hiddenControl({ name: "secret", default: "x" }) };
  const { ref, action } = renderForm([textField("name"), hidden]);

  act(() => ref.current!.getControl("secret").setError("Bad token."));
  await send();

  expect(screen.getByRole("alert").textContent).toContain("secret: Bad token.");
  expect(action).not.toHaveBeenCalled();
});

// Async handlers

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

test("a control shows a spinner while its handler runs", async () => {
  const load = deferred();
  renderForm([withHandler("a", () => load.promise)]);

  type("a", "x");
  expect(screen.getByRole("progressbar")).toBeTruthy();

  await act(async () => load.resolve());
  expect(screen.queryByRole("progressbar")).toBeNull();
});

test("Send waits for a running handler, and then sends the value that the handler set", async () => {
  const load = deferred();
  const onChange = async (_value: string | undefined, _control: ControlHandle, form: FormHandle) => {
    await load.promise;
    form.getControl("b").setValue("loaded");
  };
  const { action } = renderForm([withHandler("a", onChange), textField("b")]);

  type("a", "x");
  await send();
  expect(action).not.toHaveBeenCalled();

  await act(async () => load.resolve());

  expect(action).toHaveBeenCalledTimes(1);
  expect(action.mock.calls[0][0].values).toEqual({ a: "x", b: "loaded" });
});

test("a second change during a handler starts a second run, and both runs end", async () => {
  const runs = [deferred(), deferred()];
  let started = 0;
  const onChange = vi.fn(() => runs[started++].promise);
  renderForm([withHandler("a", onChange)]);

  type("a", "one");
  type("a", "two");
  expect(onChange).toHaveBeenCalledTimes(2);

  await act(async () => runs[0].resolve());
  expect(screen.getByRole("progressbar")).toBeTruthy();

  await act(async () => runs[1].resolve());
  expect(screen.queryByRole("progressbar")).toBeNull();
});

test("a handler that rejects shows its message under the control, and the console gets the error", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const failure = new Error("City load failed.");
  renderForm([withHandler("a", () => Promise.reject(failure))]);

  type("a", "x");
  await act(async () => {});

  expect(screen.getByText("City load failed.")).toBeTruthy();
  expect(log).toHaveBeenCalledWith(failure);
  log.mockRestore();
});

test("a sync handler that throws shows its message, and the error stays until the next change", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const onChange = (value: string | undefined) => {
    if (value === "bad") throw new Error("Bad input.");
  };
  renderForm([withHandler("a", onChange)]);

  type("a", "bad");
  await act(async () => {});
  expect(screen.getByText("Bad input.")).toBeTruthy();

  type("a", "good");
  expect(screen.queryByText("Bad input.")).toBeNull();
  log.mockRestore();
});

// triggerOnChange

test("triggerOnChange runs the handler with the current value", async () => {
  const onChange = vi.fn();
  const { ref } = renderForm([withHandler("a", onChange, { default: "start" })]);

  await act(async () => ref.current!.getControl("a").triggerOnChange());

  expect(onChange.mock.calls[0][0]).toBe("start");
});

test("the promise of triggerOnChange ends with the handler, and it does not reject", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { ref } = renderForm([withHandler("a", () => Promise.reject(new Error("Nope.")))]);

  await act(async () => {
    await expect(ref.current!.getControl("a").triggerOnChange()).resolves.toBeUndefined();
  });

  expect(screen.getByText("Nope.")).toBeTruthy();
  log.mockRestore();
});

test("triggerOnChange on a control with no handler ends at once", async () => {
  const { ref } = renderForm([textField("a")]);

  await expect(ref.current!.getControl("a").triggerOnChange()).resolves.toBeUndefined();
});

test("a handler that waits for a triggered handler sees what it set", async () => {
  const seen: unknown[] = [];
  const onB = async (_value: string | undefined, _control: ControlHandle, form: FormHandle) => {
    await Promise.resolve();
    form.getControl("c").setValue("from b");
  };
  const onA = async (_value: string | undefined, _control: ControlHandle, form: FormHandle) => {
    await form.getControl("b").triggerOnChange();
    seen.push(form.getControl("c").getValue());
  };
  renderForm([withHandler("a", onA), withHandler("b", onB), textField("c")]);

  type("a", "x");
  await act(async () => {});

  expect(seen).toEqual(["from b"]);
});

test("a handler does not run again while it is in the chain, and the console gets a warning", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const onA = vi.fn(async (_value: unknown, _control: ControlHandle, form: FormHandle) => {
    await form.getControl("b").triggerOnChange();
  });
  const onB = vi.fn(async (_value: unknown, _control: ControlHandle, form: FormHandle) => {
    await form.getControl("a").triggerOnChange();
  });
  renderForm([withHandler("a", onA), withHandler("b", onB)]);

  type("a", "x");
  await act(async () => {});

  expect(onA).toHaveBeenCalledTimes(1);
  expect(onB).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});

// Choice controls

const CITIES = [
  { value: "bg", label: "Belgrade" },
  { value: "ns", label: "Novi Sad" },
];

function selectField(name: string, extra: Record<string, unknown> = {}): FormField {
  return { label: name, control: selectControl({ name, options: CITIES, ...extra }) as FormField["control"] };
}

function select(name: string): HTMLSelectElement {
  return input(name) as unknown as HTMLSelectElement;
}

function optionLabels(name: string): string[] {
  return Array.from(select(name).options).map((option) => option.textContent ?? "");
}

test("getChoiceControl throws on a field that is not a choice field, and on an unknown field", () => {
  const { ref } = renderForm([textField("a"), selectField("city")]);

  expect(() => ref.current!.getChoiceControl("a")).toThrow(/"a"/);
  expect(() => ref.current!.getChoiceControl("nope")).toThrow(/nope/);
  expect(() => ref.current!.getChoiceControl("city")).not.toThrow();
});

test("setOptions replaces the options that the user sees, and config shows them", () => {
  const { ref } = renderForm([selectField("city")]);
  const city = ref.current!.getChoiceControl("city");

  act(() => city.setOptions([{ value: "nis", label: "Nis" }]));

  expect(optionLabels("city")).toEqual(["—", "Nis"]);
  expect((city.config as { options: unknown }).options).toEqual([{ value: "nis", label: "Nis" }]);
});

test("setOptions clears a value that is not in the new options, and runs no handler", () => {
  const onChange = vi.fn();
  const { ref } = renderForm([selectField("city", { default: "bg", onChange })]);

  act(() => ref.current!.getChoiceControl("city").setOptions([{ value: "nis", label: "Nis" }]));

  expect(select("city").value).toBe("");
  expect(onChange).not.toHaveBeenCalled();
});

test("setOptions keeps a value that is still in the new options", () => {
  const { ref } = renderForm([selectField("city", { default: "bg" })]);

  act(() => ref.current!.getChoiceControl("city").setOptions([{ value: "bg", label: "Beograd" }]));

  expect(select("city").value).toBe("bg");
});

test("setOptions removes only the gone values of a multiple select", () => {
  const { ref } = renderForm([selectField("city", { multiple: true, default: ["bg", "ns"] })]);

  act(() => ref.current!.getChoiceControl("city").setOptions([{ value: "ns", label: "Novi Sad" }]));

  expect(ref.current!.getControl("city").getValue()).toEqual(["ns"]);
});

test("getControl on a choice field gives a handle that has setOptions, so a cast works", () => {
  const { ref } = renderForm([selectField("city")]);

  const city = ref.current!.getControl("city") as unknown as { setOptions(options: unknown[]): void };

  expect(typeof city.setOptions).toBe("function");
});

test("send again resets the replaced options", async () => {
  const { ref } = renderForm([selectField("city")], { sendAgain: true });

  act(() => ref.current!.getChoiceControl("city").setOptions([{ value: "nis", label: "Nis" }]));
  await send();
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));

  expect(optionLabels("city")).toEqual(["—", "Belgrade", "Novi Sad"]);
});

// Disabled input

test("disableInput blocks the input, and enableInput allows it again", () => {
  const { ref } = renderForm([textField("a")]);

  act(() => ref.current!.getControl("a").disableInput());
  expect(input("a").disabled).toBe(true);

  act(() => ref.current!.getControl("a").enableInput());
  expect(input("a").disabled).toBe(false);
});

test("the form still sends the value of a disabled control", async () => {
  const { ref, action } = renderForm([withHandler("a", undefined, { default: "kept" })]);

  act(() => ref.current!.getControl("a").disableInput());
  await send();

  expect(action.mock.calls[0][0].values).toEqual({ a: "kept" });
});

test("setValue and triggerOnChange still work on a disabled control", async () => {
  const onChange = vi.fn();
  const { ref } = renderForm([withHandler("a", onChange)]);

  act(() => ref.current!.getControl("a").disableInput());
  act(() => ref.current!.getControl("a").setValue("set"));
  await act(async () => ref.current!.getControl("a").triggerOnChange());

  expect(input("a").value).toBe("set");
  expect(onChange).toHaveBeenCalledTimes(1);
});

test("a file field with no prepare stays disabled after enableInput", () => {
  const fileField: FormField = {
    label: "CV",
    control: fileuploadControl({ name: "cv", fileTypes: ["application/pdf"], maxFileSize: 1000, uploadLocation: "forms/3", uploadValidTime: 1800, multiple: false }),
  };
  const { ref } = renderForm([fileField]);

  act(() => ref.current!.getControl("cv").enableInput());

  expect((screen.getByLabelText(/CV/) as HTMLInputElement).disabled).toBe(true);
});

test("send again enables all controls again", async () => {
  const { ref } = renderForm([textField("a")], { sendAgain: true });

  act(() => ref.current!.getControl("a").disableInput());
  await send();
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));

  expect(input("a").disabled).toBe(false);
});

test("a dev error shows even when the form check has an error on the same field", () => {
  const { ref } = renderForm([textField("a", { inputType: "email" })]);

  type("a", "nope");
  act(() => ref.current!.getControl("a").setError("This address is taken."));

  expect(screen.getByText("This address is taken.")).toBeTruthy();
});

// Fixes after the review

test("a handler that ends after send again changes nothing in the reset form", async () => {
  const load = deferred();
  const onChange = async (_value: string | undefined, control: ControlHandle, form: FormHandle) => {
    await load.promise;
    form.getControl("b").setValue("late");
    control.setError("late error");
  };
  const { ref } = renderForm([withHandler("a", onChange), textField("b")], { sendAgain: true });

  await send();
  act(() => {
    void ref.current!.getControl("a").triggerOnChange();
  });
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));
  await act(async () => load.resolve());

  expect(input("b").value).toBe("");
  expect(screen.queryByText("late error")).toBeNull();
});

test("a handle from outside the form still works after send again", async () => {
  const { ref } = renderForm([textField("a")], { sendAgain: true });

  await send();
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));
  act(() => ref.current!.getControl("a").setValue("after"));

  expect(input("a").value).toBe("after");
});

test("setOptions removes the error of a field that it cleared", async () => {
  const { ref, action } = renderForm([selectField("city", { default: "bg" })]);
  action.mockResolvedValueOnce({ ok: false, fieldErrors: { city: "Server says no." } });

  await send();
  expect(screen.getByText("Server says no.")).toBeTruthy();

  act(() => ref.current!.getChoiceControl("city").setOptions([{ value: "nis", label: "Nis" }]));

  expect(screen.queryByText("Server says no.")).toBeNull();
});

test("the button shows a spinner while Send waits for a handler", async () => {
  const load = deferred();
  renderForm([withHandler("a", () => load.promise)]);

  const button = sendButton();

  type("a", "x");
  await send();
  expect(button.querySelector("svg")).not.toBeNull();

  await act(async () => load.resolve());
  expect(button.querySelector("svg")).toBeNull();
});

test("setOptions removes only the gone values of a toggles field", () => {
  const toggles: FormField = {
    label: "Days",
    control: togglesControl({ name: "days", options: CITIES, default: ["bg", "ns"] }) as FormField["control"],
  };
  const { ref } = renderForm([toggles]);

  act(() => ref.current!.getChoiceControl("days").setOptions([{ value: "bg", label: "Belgrade" }]));

  expect(ref.current!.getControl("days").getValue()).toEqual(["bg"]);
});

test("send again removes the error of a handler that threw", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { ref } = renderForm([withHandler("a", () => Promise.reject(new Error("Load failed.")))], { sendAgain: true });

  await act(async () => ref.current!.getControl("a").triggerOnChange());
  expect(screen.getByText("Load failed.")).toBeTruthy();
  await send();
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));

  expect(screen.queryByText("Load failed.")).toBeNull();
  log.mockRestore();
});

test("the handler of a hidden field runs from triggerOnChange with its default", async () => {
  const onChange = vi.fn();
  const hidden: FormField = { control: hiddenControl({ name: "token", default: "abc", onChange }) };
  const { ref } = renderForm([textField("a"), hidden]);

  expect(onChange).not.toHaveBeenCalled();
  await act(async () => ref.current!.getControl("token").triggerOnChange());

  expect(onChange.mock.calls[0][0]).toBe("abc");
});

test("a field view gives the control the onChange of the form, not the one of the field", () => {
  const fromField = vi.fn();
  const fromForm = vi.fn();
  const field = textField("a", { onChange: fromField });
  render(<FieldView field={field} id="a" value="" onChange={fromForm} />);

  fireEvent.change(screen.getByLabelText("a"), { target: { value: "x" } });

  expect(fromForm).toHaveBeenCalledWith("x");
  expect(fromField).not.toHaveBeenCalled();
});
