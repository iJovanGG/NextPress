// @vitest-environment jsdom

import { createRef } from "react";
import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import NextpressForm, { type SubmitAction } from "NextPress/forms/client/NextpressForm";
import NextpressFormFields from "NextPress/forms/client/NextpressFormFields";
import NextpressFormSubmitButton from "NextPress/forms/client/NextpressFormSubmitButton";
import type { ControlHandle, FormHandle } from "NextPress/forms/shared/formHandles";
import type { FormField } from "NextPress/forms/shared/formTypes";

afterEach(cleanup);

function textField(name: string, extra: Record<string, unknown> = {}): FormField {
  return { label: name, control: textControl({ name, default: "", ...extra }) };
}

function renderForm(fields: FormField[], extra: { className?: string } = {}) {
  const ref = createRef<FormHandle>();
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  const { container } = render(
    <NextpressForm ref={ref} action={action} fields={fields} {...extra}>
      <NextpressFormFields />
      <NextpressFormSubmitButton text="Send" />
    </NextpressForm>
  );
  const form = container.querySelector("form") as HTMLFormElement;
  return { ref, action, form };
}

function input(name: string): HTMLInputElement {
  return screen.getByLabelText(new RegExp(name), { selector: "input" }) as HTMLInputElement;
}

test("the className prop goes on the form element after np-form", () => {
  const { form } = renderForm([textField("a")], { className: "mine other" });

  expect(form.classList.contains("np-form")).toBe(true);
  expect(form.classList.contains("mine")).toBe(true);
  expect(form.classList.contains("other")).toBe(true);
});

test("addClasses adds each name once, also from a name with spaces", () => {
  const { ref, form } = renderForm([textField("a")]);

  act(() => ref.current!.addClasses("one two"));
  act(() => ref.current!.addClasses("two", "three"));

  const names = form.className.split(" ");
  expect(names.filter((name) => name === "two")).toHaveLength(1);
  expect(names).toEqual(expect.arrayContaining(["one", "two", "three"]));
});

test("removeClasses removes only the names that it gets and never the base classes", () => {
  const { ref, form } = renderForm([textField("a")], { className: "mine" });
  act(() => ref.current!.addClasses("one two three"));

  act(() => ref.current!.removeClasses("one", "three"));
  expect(form.classList.contains("one")).toBe(false);
  expect(form.classList.contains("three")).toBe(false);
  expect(form.classList.contains("two")).toBe(true);

  act(() => ref.current!.removeClasses("np-form mine"));
  expect(form.classList.contains("np-form")).toBe(true);
  expect(form.classList.contains("mine")).toBe(true);
});

test("a change handler can call addClasses on the form", () => {
  const onChange = (_value: string | undefined, _control: ControlHandle, handle: FormHandle) => handle.addClasses("changed");
  const { form } = renderForm([textField("a", { onChange })]);

  fireEvent.change(input("a"), { target: { value: "x" } });

  expect(form.classList.contains("changed")).toBe(true);
});

test("reset makes a sent form editable again with the start values", async () => {
  const { ref, form, action } = renderForm([textField("a", { default: "start" })]);
  fireEvent.change(input("a"), { target: { value: "typed" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(form.hasAttribute("inert")).toBe(true));
  expect(action).toHaveBeenCalledTimes(1);

  act(() => ref.current!.reset());

  expect(form.hasAttribute("inert")).toBe(false);
  expect(input("a").value).toBe("start");
});

test("a handle from before a reset does nothing", () => {
  let stale: FormHandle | undefined;
  const onChange = (_value: string | undefined, _control: ControlHandle, handle: FormHandle) => {
    stale = handle;
  };
  const { ref, form } = renderForm([textField("a", { onChange })]);
  fireEvent.change(input("a"), { target: { value: "x" } });

  act(() => ref.current!.reset());
  act(() => stale!.addClasses("late"));

  expect(form.classList.contains("late")).toBe(false);
});
