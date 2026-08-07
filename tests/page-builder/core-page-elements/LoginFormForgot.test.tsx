// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import LoginFormElement from "NextPress/page-builder/elements/components/LoginFormElement";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubFetch(response: Response) {
  const fetchMock = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

// The label of a required field ends with a mark, so the text match is a prefix.
function field(label: string): HTMLInputElement {
  return screen.getByLabelText(new RegExp(`^${label}`)) as HTMLInputElement;
}

function typeEmail(value: string) {
  fireEvent.change(field("Email"), { target: { value } });
}

test("the link opens the forgot view with the typed email", () => {
  render(<LoginFormElement />);
  typeEmail("ann@test.local");

  fireEvent.click(screen.getByText("Forgot password?"));

  expect(screen.queryByLabelText(/^Password/)).toBeNull();
  expect(field("Email").value).toBe("ann@test.local");
});

test("Back to sign in returns to the sign-in view with the typed email", () => {
  render(<LoginFormElement />);
  fireEvent.click(screen.getByText("Forgot password?"));
  typeEmail("bo@test.local");

  fireEvent.click(screen.getByText("Back to sign in"));

  expect(field("Password")).toBeTruthy();
  expect(field("Email").value).toBe("bo@test.local");
});

test("the forgot submit posts the email as JSON and shows the sent message", async () => {
  const fetchMock = stubFetch(Response.json({ ok: true }));
  render(<LoginFormElement />);
  typeEmail("ann@test.local");
  fireEvent.click(screen.getByText("Forgot password?"));

  fireEvent.click(screen.getByText("Send reset link"));

  await waitFor(() =>
    expect(screen.getByText("If an account exists for this email, we sent a link.")).toBeTruthy()
  );
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/auth/request-password-reset");
  expect(JSON.parse(init.body as string)).toMatchObject({ values: { email: "ann@test.local" }, honeypot: "" });
});

test("a failed request shows an error, not the sent message", async () => {
  stubFetch(Response.json({ ok: false, error: "the request failed" }, { status: 500 }));
  render(<LoginFormElement />);
  typeEmail("ann@test.local");
  fireEvent.click(screen.getByText("Forgot password?"));

  fireEvent.click(screen.getByText("Send reset link"));

  await waitFor(() => expect(screen.getByText("the request failed")).toBeTruthy());
  expect(screen.queryByText(/we sent a link/)).toBeNull();
});

test("the too-many message of the server shows in the form", async () => {
  stubFetch(Response.json({ ok: false, error: "Too many submissions. Try again in 4 minutes." }, { status: 429 }));
  render(<LoginFormElement />);
  typeEmail("ann@test.local");
  fireEvent.click(screen.getByText("Forgot password?"));

  fireEvent.click(screen.getByText("Send reset link"));

  await waitFor(() => expect(screen.getByText("Too many submissions. Try again in 4 minutes.")).toBeTruthy());
});

test("the sign-in submit posts the email and the password as JSON", async () => {
  const fetchMock = stubFetch(Response.json({ ok: false, error: "Invalid email or password." }, { status: 401 }));
  render(<LoginFormElement />);
  typeEmail("ann@test.local");
  fireEvent.change(field("Password"), { target: { value: "secret-1" } });

  fireEvent.click(screen.getByText("Sign in", { selector: "button" }));

  await waitFor(() => expect(screen.getByText("Invalid email or password.")).toBeTruthy());
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("/api/auth/login");
  expect(JSON.parse(init.body as string).values).toEqual({ email: "ann@test.local", password: "secret-1" });
});

test("the new texts come from the settings", () => {
  render(
    <LoginFormElement
      settings={{
        forgotTitle: "Get a link",
        forgotSubmitLabel: "Mail me",
        forgotSentMessage: "Look in your mailbox.",
      }}
    />
  );

  fireEvent.click(screen.getByText("Forgot password?"));
  expect(screen.getByText("Get a link")).toBeTruthy();
  expect(screen.getByText("Mail me")).toBeTruthy();
});

test("the forgot description shows in the forgot view only", () => {
  render(
    <LoginFormElement
      settings={{ description: "Sign in text.", forgotDescription: "We mail you a link." }}
    />
  );

  expect(screen.queryByText("We mail you a link.")).toBeNull();
  expect(screen.getByText("Sign in text.")).toBeTruthy();

  fireEvent.click(screen.getByText("Forgot password?"));

  expect(screen.getByText("We mail you a link.")).toBeTruthy();
  expect(screen.queryByText("Sign in text.")).toBeNull();
});
