// @vitest-environment jsdom

import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { fileuploadControl } from "NextPress/components/input-controls/factory/fileuploadControl";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ClassicNextpressForm from "NextPress/forms/client/ClassicNextpressForm";
import { BotDetectionProvider } from "NextPress/forms/client/BotDetectionContext";
import NextpressForm, { type PrepareAction, type SubmitAction } from "NextPress/forms/client/NextpressForm";
import NextpressFormBotDetection from "NextPress/forms/client/NextpressFormBotDetection";
import NextpressFormFields from "NextPress/forms/client/NextpressFormFields";
import NextpressFormSubmitButton from "NextPress/forms/client/NextpressFormSubmitButton";
import type { FormField } from "NextPress/forms/shared/formTypes";

interface FakeWidget {
  container: HTMLElement;
  options: Record<string, unknown>;
}

let widgets: FakeWidget[] = [];

function installTurnstile() {
  window.turnstile = {
    render: vi.fn((container: HTMLElement, options: Record<string, unknown>) => {
      widgets.push({ container, options });
      return `widget-${widgets.length}`;
    }),
    remove: vi.fn(),
  };
}

beforeEach(() => {
  widgets = [];
  installTurnstile();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.turnstile;
  document.querySelectorAll("script").forEach((script) => script.remove());
});

const FIELDS: FormField[] = [{ label: "a", control: textControl({ name: "a", default: "" }) }];

function ok() {
  return vi.fn<SubmitAction>(async () => ({ ok: true }));
}

function withKey(children: ReactNode) {
  return <BotDetectionProvider siteKey="site-key">{children}</BotDetectionProvider>;
}

function withoutKey(children: ReactNode) {
  return <BotDetectionProvider siteKey={undefined}>{children}</BotDetectionProvider>;
}

function plainForm(action: SubmitAction, extra: { inert?: boolean } = {}) {
  return (
    <NextpressForm action={action} fields={FIELDS} {...extra}>
      <NextpressFormFields />
      <NextpressFormBotDetection />
      <div className="actions">
        <NextpressFormSubmitButton text="Send" />
      </div>
    </NextpressForm>
  );
}

function send() {
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

test("without a site key the form shows no widget and sends no token", async () => {
  const action = ok();
  render(withoutKey(plainForm(action)));

  send();

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(widgets).toHaveLength(0);
  expect(action.mock.calls[0][0].botToken).toBeUndefined();
});

test("a form without NextpressFormBotDetection shows no widget and sends no token, also with a site key", async () => {
  const action = ok();
  render(
    withKey(
      <NextpressForm action={action} fields={FIELDS}>
        <NextpressFormFields />
        <NextpressFormSubmitButton text="Send" />
      </NextpressForm>,
    ),
  );

  send();

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(widgets).toHaveLength(0);
  expect(action.mock.calls[0][0].botToken).toBeUndefined();
});

test("a classic form with botDetection false shows no widget even with a site key", () => {
  render(withKey(<ClassicNextpressForm action={ok()} fields={FIELDS} submitLabel="Send" botDetection={false} />));

  expect(widgets).toHaveLength(0);
});

test("an inert form shows no widget and starts no challenge", () => {
  const { container } = render(withKey(plainForm(ok(), { inert: true })));

  expect(widgets).toHaveLength(0);
  expect(container.querySelector(".np-form__bot-detection")).toBeNull();
});

test("with a site key the widget renders with an automatic theme, a flexible size and shows only when the visitor must interact", () => {
  render(withKey(plainForm(ok())));

  expect(widgets).toHaveLength(1);
  expect(widgets[0].options).toMatchObject({
    sitekey: "site-key",
    theme: "auto",
    size: "flexible",
    appearance: "interaction-only",
  });
});

test("the appearance prop of NextpressFormBotDetection goes to the widget", () => {
  render(
    withKey(
      <NextpressForm action={ok()} fields={FIELDS}>
        <NextpressFormBotDetection appearance="always" />
      </NextpressForm>,
    ),
  );

  expect(widgets[0].options.appearance).toBe("always");
});

test("the widget sits where NextpressFormBotDetection is placed", () => {
  const { container } = render(withKey(plainForm(ok())));

  const widget = container.querySelector(".np-form__bot-detection");
  expect(widget).toBe(widgets[0].container);
  expect(widget?.nextElementSibling?.className).toBe("actions");
});

test("the widget of a classic form sits above its actions row", () => {
  const { container } = render(
    withKey(<ClassicNextpressForm action={ok()} fields={FIELDS} submitLabel="Send" />),
  );

  const widget = container.querySelector(".np-form__bot-detection");
  expect(widget?.nextElementSibling?.className).toContain("np-core-form__actions");
});

test("the token of the widget goes in the payload", async () => {
  const action = ok();
  render(withKey(plainForm(action)));

  act(() => (widgets[0].options.callback as (token: string) => void)("token-1"));
  send();

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].botToken).toBe("token-1");
});

function giveToken(widget: FakeWidget, token: string | undefined) {
  act(() => (widget.options.callback as (token: string) => void)(token as string));
}

function expireToken(widget: FakeWidget) {
  act(() => (widget.options["expired-callback"] as () => void)());
}

// Lifecycle

test("a submit before the token waits in the busy state, then sends with the token", async () => {
  const action = ok();
  render(withKey(plainForm(action)));

  send();

  expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
  expect(action).not.toHaveBeenCalled();

  giveToken(widgets[0], "late-token");

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].botToken).toBe("late-token");
});

test("after 10 seconds without a token the form shows an error and sends nothing", async () => {
  vi.useFakeTimers();
  try {
    const action = ok();
    render(withKey(plainForm(action)));

    send();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(screen.getByRole("alert").textContent).toBe("The bot check failed. Try again.");
    expect(action).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test("a script that does not load shows the blocker message and sends nothing", async () => {
  delete window.turnstile;
  const action = ok();
  render(withKey(plainForm(action)));

  act(() => {
    document.querySelector("script")?.dispatchEvent(new Event("error"));
  });
  send();

  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe("The bot check could not load. Turn off blockers for this site or try again later.");
  expect(action).not.toHaveBeenCalled();
});

test("an error of the widget shows the bot check error at once, not after 10 seconds", async () => {
  const action = ok();
  render(withKey(plainForm(action)));

  act(() => (widgets[0].options["error-callback"] as () => void)());
  send();

  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe("The bot check failed. Try again.");
  expect(action).not.toHaveBeenCalled();
});

test("a token that arrives after a widget error clears the error, and the send works", async () => {
  const action = ok();
  render(withKey(plainForm(action)));
  act(() => (widgets[0].options["error-callback"] as () => void)());
  giveToken(widgets[0], "recovered");

  send();

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].botToken).toBe("recovered");
});

test("after a widget error the form starts a new widget, and the next send works with its token", async () => {
  const action = ok();
  render(withKey(plainForm(action)));
  act(() => (widgets[0].options["error-callback"] as () => void)());
  send();
  await screen.findByRole("alert");

  expect(widgets).toHaveLength(2);
  giveToken(widgets[1], "fresh");
  send();

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].botToken).toBe("fresh");
});

test("after a blocked script, a new send loads the script again and works when it loads", async () => {
  delete window.turnstile;
  const action = ok();
  render(withKey(plainForm(action)));
  const blocked = document.querySelector("script") as HTMLScriptElement;
  act(() => {
    blocked.dispatchEvent(new Event("error"));
  });
  send();
  await screen.findByText("The bot check could not load. Turn off blockers for this site or try again later.");

  const retry = document.querySelector("script") as HTMLScriptElement;
  expect(retry).not.toBe(blocked);
  expect(document.querySelectorAll("script")).toHaveLength(1);

  installTurnstile();
  act(() => {
    retry.dispatchEvent(new Event("load"));
  });
  giveToken(widgets[0], "after-retry");
  send();

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].botToken).toBe("after-retry");
});

test("a form with a field error does not wait for the token", async () => {
  const required: FormField[] = [{ label: "a", control: textControl({ name: "a", required: true, default: "" }) }];
  const action = ok();
  render(withKey(<NextpressForm action={action} fields={required}><NextpressFormFields /><NextpressFormSubmitButton text="Send" /></NextpressForm>));

  send();

  await waitFor(() => expect(screen.getAllByText(/required/i).length).toBeGreaterThan(0));
  expect(action).not.toHaveBeenCalled();
});

test("a failed send starts the widget again, and the next send waits for the new token", async () => {
  const action = vi.fn<SubmitAction>().mockResolvedValueOnce({ ok: false, error: "No." }).mockResolvedValue({ ok: true });
  render(withKey(plainForm(action)));
  giveToken(widgets[0], "token-1");

  send();
  await screen.findByRole("alert");

  await waitFor(() => expect(widgets).toHaveLength(2));
  expect(window.turnstile?.remove).toHaveBeenCalledWith("widget-1");

  send();
  expect(action).toHaveBeenCalledTimes(1);

  giveToken(widgets[1], "token-2");
  await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
  expect(action.mock.calls[1][0].botToken).toBe("token-2");
});

test("a reset after a successful send starts the widget again", async () => {
  const action = ok();
  render(
    withKey(
      <NextpressForm action={action} fields={FIELDS} onSuccess={(_result, form) => form.reset()}>
        <NextpressFormFields />
        <NextpressFormBotDetection />
        <NextpressFormSubmitButton text="Send" />
      </NextpressForm>,
    ),
  );
  giveToken(widgets[0], "token-1");

  send();

  await waitFor(() => expect(widgets).toHaveLength(2));
});

test("an expired token is not sent, and the form waits for the new token", async () => {
  const action = ok();
  render(withKey(plainForm(action)));
  giveToken(widgets[0], "old");
  expireToken(widgets[0]);

  send();
  expect(action).not.toHaveBeenCalled();

  giveToken(widgets[0], "fresh");
  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].botToken).toBe("fresh");
});

// Position

function widgetCount(container: HTMLElement): number {
  return container.querySelectorAll(".np-form__bot-detection").length;
}

test("NextpressFormBotDetection renders the widget at its position, also inside a wrapper", () => {
  const { container } = render(
    withKey(
      <NextpressForm action={ok()} fields={FIELDS}>
        <div className="all">
          <NextpressFormFields />
          <p className="before">before</p>
          <NextpressFormBotDetection />
          <p className="after">after</p>
          <NextpressFormSubmitButton text="Send" />
        </div>
      </NextpressForm>,
    ),
  );

  expect(widgetCount(container)).toBe(1);
  expect(widgets).toHaveLength(1);
  const widget = container.querySelector(".np-form__bot-detection");
  expect(widget?.previousElementSibling?.className).toBe("before");
  expect(widget?.nextElementSibling?.className).toBe("after");
});

test("NextpressFormBotDetection renders nothing without a site key", () => {
  const { container } = render(
    withoutKey(
      <NextpressForm action={ok()} fields={FIELDS}>
        <NextpressFormBotDetection />
      </NextpressForm>,
    ),
  );

  expect(widgetCount(container)).toBe(0);
});

test("NextpressFormBotDetection outside a form throws the same error as the other children", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});

  expect(() => render(<NextpressFormBotDetection />)).toThrow("This component must be inside a NextpressForm.");
});

// Files

const FILE_FIELD: FormField = {
  label: "CV",
  control: fileuploadControl({ name: "cv",
    required: true,
    fileTypes: ["application/pdf"],
    maxFileSize: 1024 * 1024,
    uploadLocation: "forms/3",
    uploadValidTime: 1800,
    multiple: false }),
};

const UPLOAD_ID = "11111111-1111-4111-8111-111111111111";

// Every PUT finishes at once, and every file gets a "ready" verdict.
class InstantXhr {
  status = 200;
  upload = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  open() {}
  setRequestHeader() {}
  send() {
    queueMicrotask(() => this.onload?.());
  }
}

class InstantEventSource {
  static CLOSED = 2;
  readyState = 1;
  onerror = null;
  listeners = new Map<string, (event: { data: string }) => void>();

  constructor(url: string) {
    const ids = new URL(url, "http://site.test").searchParams.get("ids")?.split(",") ?? [];
    queueMicrotask(() => ids.forEach((uploadId) => this.listeners.get("ready")?.({ data: JSON.stringify({ uploadId }) })));
  }
  addEventListener(type: string, listener: (event: { data: string }) => void) {
    this.listeners.set(type, listener);
  }
  close() {}
}

test("a form with files sends one token on prepare and a new token on submit", async () => {
  vi.stubGlobal("XMLHttpRequest", InstantXhr);
  vi.stubGlobal("EventSource", InstantEventSource);
  const prepare = vi.fn<PrepareAction>(async () => ({
    ok: true,
    tickets: { cv: [{ uploadId: UPLOAD_ID, uploadUrl: "https://r2.test/a", headers: {} }] },
  }));
  const action = ok();
  render(withKey(<ClassicNextpressForm action={action} prepare={prepare} formId={3} fields={[FILE_FIELD]} submitLabel="Send" />));
  const file = new File(["x"], "cv.pdf", { type: "application/pdf" });
  fireEvent.change(screen.getByLabelText(/CV/), { target: { files: [file] } });
  giveToken(widgets[0], "prepare-token");

  send();

  await waitFor(() => expect(prepare).toHaveBeenCalled());
  expect(prepare.mock.calls[0][0].botToken).toBe("prepare-token");
  await waitFor(() => expect(widgets).toHaveLength(2));
  expect(action).not.toHaveBeenCalled();

  giveToken(widgets[1], "submit-token");

  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(action.mock.calls[0][0].botToken).toBe("submit-token");
});

test("the Turnstile script loads one time for many forms when the browser has no widget API yet", () => {
  delete window.turnstile;

  render(withKey(<>{plainForm(ok())}{plainForm(ok())}</>));

  const scripts = document.querySelectorAll('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
  expect(scripts).toHaveLength(1);
});
