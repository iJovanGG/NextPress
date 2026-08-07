// @vitest-environment jsdom

import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { createRef } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import ClassicNextpressForm from "NextPress/forms/client/ClassicNextpressForm";
import NextpressForm, { type SubmitAction } from "NextPress/forms/client/NextpressForm";
import NextpressFormFields from "NextPress/forms/client/NextpressFormFields";
import NextpressFormSubmitButton from "NextPress/forms/client/NextpressFormSubmitButton";
import type { FormHandle } from "NextPress/forms/shared/formHandles";
import type { FormField } from "NextPress/forms/shared/formTypes";

afterEach(cleanup);

const FIELDS: FormField[] = [{ label: "a", control: textControl({ name: "a", default: "" }) }];

function renderPlain(action: SubmitAction, onSuccess = vi.fn()) {
  const { container } = render(
    <NextpressForm action={action} fields={FIELDS} onSuccess={onSuccess}>
      <NextpressFormFields />
      <NextpressFormSubmitButton text="Send" />
    </NextpressForm>
  );
  return { form: container.querySelector("form") as HTMLFormElement, onSuccess };
}

function send() {
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

test("onSuccess runs once with the result and a form handle after a successful send", async () => {
  const { onSuccess } = renderPlain(async () => ({ ok: true }));

  send();

  await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  const [result, handle] = onSuccess.mock.calls[0];
  expect(result).toEqual({ ok: true });
  expect(typeof handle.addClasses).toBe("function");
});

test("onSuccess does not run after a failed send", async () => {
  const { onSuccess } = renderPlain(async () => ({ ok: false, error: "No." }));

  send();

  await screen.findByRole("alert");
  expect(onSuccess).not.toHaveBeenCalled();
});

test("a plain form shows no success view, and stays locked until a reset", async () => {
  const { form, onSuccess } = renderPlain(async () => ({ ok: true }));

  send();

  await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("button", { name: "Send again", hidden: true })).toBeNull();
  expect(form.hasAttribute("inert")).toBe(true);
  expect(form.hasAttribute("aria-hidden")).toBe(true);
  expect(form.className).not.toContain("opacity-30");
});

test("a classic form shows its overlay and then calls the onSuccess of its caller", async () => {
  const onSuccess = vi.fn();
  render(<ClassicNextpressForm action={async () => ({ ok: true })} fields={FIELDS} submitLabel="Send" onSuccess={onSuccess} />);

  send();

  await screen.findByText("Thank you. The form was sent.");
  expect(onSuccess).toHaveBeenCalledTimes(1);
});

test("a reset from outside hides the overlay of a classic form", async () => {
  const ref = createRef<FormHandle>();
  render(<ClassicNextpressForm ref={ref} action={async () => ({ ok: true })} fields={FIELDS} submitLabel="Send" />);
  send();
  await screen.findByText("Thank you. The form was sent.");

  act(() => ref.current!.reset());

  expect(screen.queryByText("Thank you. The form was sent.")).toBeNull();
});

test("Send again uses the button class of the form", async () => {
  render(
    <ClassicNextpressForm
      action={async () => ({ ok: true })}
      fields={FIELDS}
      submitLabel="Send"
      sendAgain
      buttonClassName="my-button"
    />
  );

  send();

  const again = await screen.findByRole("button", { name: "Send again" });
  expect(again.className).toContain("my-button");
});

test("while a promise from onSuccess runs, the button stays busy and disabled", async () => {
  let finish = () => {};
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  renderPlain(async () => ({ ok: true }), vi.fn(() => pending));

  send();

  await waitFor(() => expect(screen.getByRole("button")).toHaveProperty("disabled", true));
  expect(document.querySelector(".np-form__spinner")).not.toBeNull();

  await act(async () => finish());

  expect(document.querySelector(".np-form__spinner")).toBeNull();
});

test("a sync onSuccess that resets the form keeps the form editable", async () => {
  renderPlain(async () => ({ ok: true }), vi.fn((_result, handle: FormHandle) => handle.reset()));

  send();

  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toHaveProperty("disabled", false));
  expect(document.querySelector("form")?.hasAttribute("inert")).toBe(false);
});
