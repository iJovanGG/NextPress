// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { BotDetectionProvider } from "NextPress/forms/client/BotDetectionContext";
import LoginFormElement from "NextPress/page-builder/elements/components/LoginFormElement";
import ResetPasswordFormElement from "NextPress/page-builder/elements/components/ResetPasswordFormElement";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.turnstile;
  window.history.pushState({}, "", "/");
});

function openWithToken(token?: string) {
  window.history.pushState({}, "", token ? `/reset-password?token=${token}` : "/reset-password");
}

function stubFetch(response: Response) {
  const fetchMock = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

// The label of a required field ends with a mark, so the text match is a prefix.
function field(label: string): HTMLInputElement {
  return screen.getByLabelText(new RegExp(`^${label}`)) as HTMLInputElement;
}

function fill(newPassword: string, confirm: string) {
  fireEvent.change(field("New password"), { target: { value: newPassword } });
  fireEvent.change(field("Confirm password"), { target: { value: confirm } });
}

function submit() {
  fireEvent.click(screen.getByText("Set new password"));
}

test("no token shows the not valid message and no form", () => {
  openWithToken();
  render(<ResetPasswordFormElement />);

  expect(screen.getByText("This link is not valid.")).toBeTruthy();
  expect(screen.queryByLabelText(/^New password/)).toBeNull();
  expect(screen.getByText("Back to sign in").getAttribute("href")).toBe("/login");
});

test("both password fields hide what the user types", () => {
  openWithToken("abc");
  render(<ResetPasswordFormElement />);

  expect(field("New password").type).toBe("password");
  expect(field("Confirm password").type).toBe("password");
});

test("the submit posts the token, the new password and the confirmation as JSON", async () => {
  openWithToken("abc");
  const fetchMock = stubFetch(Response.json({ ok: true }));
  render(<ResetPasswordFormElement />);
  fill("new-password-2", "new-password-2");

  submit();

  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/auth/reset-password");
  expect(JSON.parse(init.body as string)).toMatchObject({
    values: { token: "abc", newPassword: "new-password-2", confirm: "new-password-2" },
    honeypot: "",
  });
});

test("success shows the changed message and a link to the login page", async () => {
  openWithToken("abc");
  stubFetch(Response.json({ ok: true }));
  render(<ResetPasswordFormElement />);
  fill("new-password-2", "new-password-2");

  submit();

  await waitFor(() => expect(screen.getByText("Your password is changed.")).toBeTruthy());
  expect(screen.queryByLabelText(/^New password/)).toBeNull();
  expect(screen.getByText("Go to sign in").getAttribute("href")).toBe("/login");
});

test("a dead token shows the expired message and a link to the login page", async () => {
  openWithToken("abc");
  stubFetch(Response.json({ ok: false, error: "This link is not valid or has expired.", code: "INVALID_TOKEN" }, { status: 400 }));
  render(<ResetPasswordFormElement />);
  fill("new-password-2", "new-password-2");

  submit();

  await waitFor(() => expect(screen.getByText("This link is not valid or has expired.")).toBeTruthy());
  expect(screen.getByText("Back to sign in").getAttribute("href")).toBe("/login");
});

test("a field error of the server shows under its field", async () => {
  openWithToken("abc");
  stubFetch(Response.json({ ok: false, fieldErrors: { newPassword: "The password must have at least 8 characters." } }, { status: 400 }));
  render(<ResetPasswordFormElement />);
  fill("short", "short");

  submit();

  await waitFor(() => expect(screen.getByText("The password must have at least 8 characters.")).toBeTruthy());
});

test("two passwords that differ show an error under the confirmation, and the form sends nothing", async () => {
  openWithToken("abc");
  const fetchMock = stubFetch(Response.json({ ok: true }));
  render(<ResetPasswordFormElement />);

  fill("new-password-2", "different-3");

  await waitFor(() => expect(screen.getByText("The two passwords do not match.")).toBeTruthy());
  submit();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a fix in the confirmation clears the error", async () => {
  openWithToken("abc");
  render(<ResetPasswordFormElement />);
  fill("new-password-2", "different-3");
  await waitFor(() => expect(screen.getByText("The two passwords do not match.")).toBeTruthy());

  fireEvent.change(field("Confirm password"), { target: { value: "new-password-2" } });

  await waitFor(() => expect(screen.queryByText("The two passwords do not match.")).toBeNull());
});

test("a fix in the new password clears the error too", async () => {
  openWithToken("abc");
  render(<ResetPasswordFormElement />);
  fill("new-password-2", "different-3");
  await waitFor(() => expect(screen.getByText("The two passwords do not match.")).toBeTruthy());

  fireEvent.change(field("New password"), { target: { value: "different-3" } });

  await waitFor(() => expect(screen.queryByText("The two passwords do not match.")).toBeNull());
});

test("a new password with no confirmation yet shows no match error", async () => {
  openWithToken("abc");
  render(<ResetPasswordFormElement />);

  fireEvent.change(field("New password"), { target: { value: "new-password-2" } });

  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.queryByText("The two passwords do not match.")).toBeNull();
});

test("the canvas component shows the form although the URL has no token", async () => {
  openWithToken();
  const { builderComponents } = await import("NextPress/page-builder/registry/builderComponents");
  const Canvas = builderComponents["core:resetpasswordform"];

  render(<Canvas />);

  expect(field("New password")).toBeTruthy();
  expect(screen.queryByText("This link is not valid.")).toBeNull();
});

test("the description shows under the heading", () => {
  openWithToken("abc");
  render(<ResetPasswordFormElement settings={{ description: "Pick a strong one." }} />);

  expect(screen.getByText("Pick a strong one.")).toBeTruthy();
});

test("the field labels are fixed", () => {
  openWithToken("abc");
  render(<ResetPasswordFormElement settings={{ passwordLabel: "Ignored", confirmLabel: "Ignored" }} />);

  expect(field("New password")).toBeTruthy();
  expect(field("Confirm password")).toBeTruthy();
});

// The bot detection widget

function installTurnstile() {
  const render = vi.fn(() => "widget");
  window.turnstile = { render, remove: vi.fn() };
  return render;
}

test("with a site key, the reset form shows the widget", () => {
  openWithToken("abc");
  const turnstileRender = installTurnstile();

  render(
    <BotDetectionProvider siteKey="site-key">
      <ResetPasswordFormElement />
    </BotDetectionProvider>
  );

  expect(turnstileRender).toHaveBeenCalledTimes(1);
});

test("with a site key, the sign-in form and the forgot form each show the widget", () => {
  const turnstileRender = installTurnstile();

  render(
    <BotDetectionProvider siteKey="site-key">
      <LoginFormElement />
    </BotDetectionProvider>
  );
  expect(turnstileRender).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByText("Forgot password?"));
  expect(turnstileRender).toHaveBeenCalledTimes(2);
});

test("without a site key, no form shows the widget", () => {
  const turnstileRender = installTurnstile();

  render(<LoginFormElement />);

  expect(turnstileRender).not.toHaveBeenCalled();
});

// The builder canvas and the password manager hints

test("in the builder, no form shows the widget and a send posts nothing", () => {
  openWithToken("abc");
  const turnstileRender = installTurnstile();
  const fetchMock = stubFetch(Response.json({ ok: true }));

  render(
    <BotDetectionProvider siteKey="site-key">
      <ResetPasswordFormElement documentContext="builder" />
      <LoginFormElement documentContext="builder" />
    </BotDetectionProvider>
  );
  submit();
  fireEvent.click(screen.getByText("Sign in", { selector: "button" }));

  expect(turnstileRender).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("the fields tell a password manager what to fill", () => {
  openWithToken("abc");
  render(
    <>
      <ResetPasswordFormElement />
      <LoginFormElement />
    </>
  );

  expect(field("New password").getAttribute("autocomplete")).toBe("new-password");
  expect(field("Confirm password").getAttribute("autocomplete")).toBe("new-password");
  expect(field("Password").getAttribute("autocomplete")).toBe("current-password");
  expect(field("Email").getAttribute("autocomplete")).toBe("username");
});
