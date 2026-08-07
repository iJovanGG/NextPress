// @vitest-environment jsdom

import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { hiddenControl } from "NextPress/components/input-controls/factory/hiddenControl";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import NextpressForm, { type SubmitAction, type SubmitResult } from "NextPress/forms/client/NextpressForm";
import NextpressFormFields from "NextPress/forms/client/NextpressFormFields";
import NextpressFormSubmitButton from "NextPress/forms/client/NextpressFormSubmitButton";
import useNextpressForm from "NextPress/forms/client/useNextpressForm";
import type { FormField } from "NextPress/forms/shared/formTypes";

afterEach(cleanup);

function field(name: string, required = false): FormField {
  return { label: name, control: textControl({ name, id: name, required }) };
}

const FIELDS = [field("a"), field("b"), field("c")];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => (resolve = settle));
  return { promise, resolve };
}

function order(container: HTMLElement): string[] {
  const parts = Array.from(container.querySelectorAll("input:not([name=website]), p"));
  return parts.map((part) => part.id || part.textContent || "");
}

function ok(): SubmitAction {
  return vi.fn<SubmitAction>(async () => ({ ok: true }));
}

function buttonNamed(name: string): HTMLButtonElement {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

// Field groups

test("a form with no field group shows no fields", () => {
  render(<NextpressForm action={ok()} fields={FIELDS} />);

  expect(screen.queryAllByRole("textbox")).toHaveLength(0);
});

test("a group with no names shows all fields", () => {
  const { container } = render(
    <NextpressForm action={ok()} fields={FIELDS}>
      <NextpressFormFields />
    </NextpressForm>,
  );

  expect(order(container)).toEqual(["a", "b", "c"]);
});

test("a group shows its fields in the order of its names, and skips an unknown name", () => {
  const { container } = render(
    <NextpressForm action={ok()} fields={FIELDS}>
      <NextpressFormFields controlNames={["c", "missing", "a"]} />
    </NextpressForm>,
  );

  expect(order(container)).toEqual(["c", "a"]);
});

test("a dev element sits between two groups", () => {
  const { container } = render(
    <NextpressForm action={ok()} fields={FIELDS}>
      <NextpressFormFields controlNames={["a"]} />
      <p>between</p>
      <NextpressFormFields controlNames={["b", "c"]} />
    </NextpressForm>,
  );

  expect(order(container)).toEqual(["a", "between", "b", "c"]);
});

test("a hidden input in a group takes no grid cell", () => {
  const { container } = render(
    <NextpressForm action={ok()} fields={[field("a"), { control: hiddenControl({ name: "token", default: "x" }) }]}>
      <NextpressFormFields />
    </NextpressForm>,
  );
  const grid = container.querySelector(".np-core-form__fields");

  expect(container.querySelector("input[type=hidden]")?.parentElement).toBe(grid);
});

// Submit button

test("the button is enabled at the start, also with an empty required field", () => {
  render(
    <NextpressForm action={ok()} fields={[field("a", true)]}>
      <NextpressFormFields />
      <NextpressFormSubmitButton text="Send" />
    </NextpressForm>,
  );

  expect(buttonNamed("Send").disabled).toBe(false);
});

test("the button is disabled while a field error shows, and enabled when the value is fixed", async () => {
  render(
    <NextpressForm action={ok()} fields={[field("a", true)]}>
      <NextpressFormFields />
      <NextpressFormSubmitButton text="Send" />
    </NextpressForm>,
  );

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  });
  expect(buttonNamed("Send").disabled).toBe(true);

  fireEvent.change(screen.getByLabelText(/a/), { target: { value: "x" } });
  expect(buttonNamed("Send").disabled).toBe(false);
});

test("during a send the button is disabled and shows the sending text, and the fields are disabled", async () => {
  const pending = deferred<SubmitResult>();
  render(
    <NextpressForm action={() => pending.promise} fields={[field("a")]}>
      <NextpressFormFields />
      <NextpressFormSubmitButton text="Send" sendingText="Sending" />
      <button type="button">Back</button>
    </NextpressForm>,
  );

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  });

  expect(buttonNamed("Sending").disabled).toBe(true);
  expect(input().disabled).toBe(true);
  expect(buttonNamed("Back").disabled).toBe(false);
  await act(async () => pending.resolve({ ok: true }));
});

test("with no sending text the button keeps its text during a send", async () => {
  const pending = deferred<SubmitResult>();
  render(
    <NextpressForm action={() => pending.promise} fields={[field("a")]}>
      <NextpressFormFields />
      <NextpressFormSubmitButton text="Send" />
    </NextpressForm>,
  );

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
  });

  expect(buttonNamed("Send").disabled).toBe(true);
  await act(async () => pending.resolve({ ok: true }));
});

test("a plain submit button child sends the form", async () => {
  const action = ok();
  render(
    <NextpressForm action={action} fields={[field("a")]}>
      <NextpressFormFields />
      <button type="submit">Go</button>
    </NextpressForm>,
  );

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
  });

  expect(action).toHaveBeenCalledOnce();
});

// useNextpressForm

function Probe() {
  const { status, busy, hasError, submit, reset } = useNextpressForm();
  return (
    <div>
      <output aria-label="state">{`${status} busy:${busy} error:${hasError}`}</output>
      <button type="button" onClick={submit}>
        Submit from code
      </button>
      <button type="button" onClick={reset}>
        Reset from code
      </button>
    </div>
  );
}

function renderProbe(action: SubmitAction, fields = [field("a")]) {
  render(
    <NextpressForm action={action} fields={fields}>
      <NextpressFormFields />
      <Probe />
    </NextpressForm>,
  );
}

function input(): HTMLInputElement {
  return document.getElementById("a") as HTMLInputElement;
}

function stateText(): string {
  return screen.getByLabelText("state").textContent ?? "";
}

async function click(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name, hidden: true }));
  });
}

test("a child sees the status go from editing to sending to sent", async () => {
  const pending = deferred<SubmitResult>();
  renderProbe(() => pending.promise);
  expect(stateText()).toBe("editing busy:false error:false");

  await click("Submit from code");
  expect(stateText()).toBe("sending busy:true error:false");

  await act(async () => pending.resolve({ ok: true }));
  expect(stateText()).toBe("sent busy:false error:false");
});

test("a child sees an error while it shows", async () => {
  renderProbe(ok(), [field("a", true)]);

  await click("Submit from code");
  expect(stateText()).toBe("editing busy:false error:true");

  fireEvent.change(input(), { target: { value: "x" } });
  expect(stateText()).toBe("editing busy:false error:false");
});

test("submit from code sends with the same checks as a click", async () => {
  const action = ok();
  renderProbe(action, [field("a", true)]);

  await click("Submit from code");
  expect(action).not.toHaveBeenCalled();

  fireEvent.change(input(), { target: { value: "x" } });
  await click("Submit from code");
  expect(action).toHaveBeenCalledOnce();
});

test("submit from code does nothing while the form sends, and after it was sent", async () => {
  const pending = deferred<SubmitResult>();
  const action = vi.fn<SubmitAction>(() => pending.promise);
  renderProbe(action);

  await click("Submit from code");
  await click("Submit from code");
  expect(action).toHaveBeenCalledOnce();

  await act(async () => pending.resolve({ ok: true }));
  await click("Submit from code");
  expect(action).toHaveBeenCalledOnce();
});

test("reset from code restores the start values and the status", async () => {
  renderProbe(ok(), [{ label: "a", control: textControl({ name: "a", id: "a", default: "start" }) }]);
  fireEvent.change(input(), { target: { value: "changed" } });
  await click("Submit from code");
  expect(stateText()).toContain("sent");

  await click("Reset from code");
  expect(stateText()).toBe("editing busy:false error:false");
  expect(input().value).toBe("start");
});

test("reset from code does nothing while the form sends", async () => {
  const pending = deferred<SubmitResult>();
  renderProbe(() => pending.promise);

  await click("Submit from code");
  await click("Reset from code");
  expect(stateText()).toContain("sending");

  await act(async () => pending.resolve({ ok: true }));
});

test("the hook throws outside a form", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  expect(() => render(<Probe />)).toThrow("NextpressForm");
  log.mockRestore();
});

test("while a handler runs before the send, the button shows the sending text and the hook shows busy", async () => {
  const handler = deferred<void>();
  const slow: FormField = { label: "a", control: textControl({ name: "a", id: "a", onChange: () => handler.promise }) };
  render(
    <NextpressForm action={ok()} fields={[slow]}>
      <NextpressFormFields />
      <NextpressFormSubmitButton text="Send" sendingText="Sending" />
      <Probe />
    </NextpressForm>,
  );

  fireEvent.change(input(), { target: { value: "x" } });
  await click("Send");

  expect(buttonNamed("Sending").disabled).toBe(true);
  expect(stateText()).toBe("editing busy:true error:false");
  await act(async () => handler.resolve());
});

test("reset from code clears a field error", async () => {
  renderProbe(ok(), [field("a", true)]);

  await click("Submit from code");
  expect(screen.getByText("This field is required.")).toBeTruthy();

  await click("Reset from code");
  expect(screen.queryByText("This field is required.")).toBeNull();
  expect(stateText()).toBe("editing busy:false error:false");
});
