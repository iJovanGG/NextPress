import { randomUUID } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";

const resetPassword = vi.hoisted(() => vi.fn());

vi.mock("NextPress/authentication/auth", () => ({ auth: { api: { resetPassword } } }));
// Each test is a new visitor, so the counts of one test do not reach the next.
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "cf-connecting-ip": randomUUID() }),
}));

const { POST } = await import("../../app/api/auth/reset-password/route");

function request(overrides: Record<string, unknown> = {}, honeypot = ""): Request {
  const values = { token: "abc", newPassword: "new-password-2", confirm: "new-password-2", ...overrides };
  return new Request("http://localhost/api/auth/reset-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ values, honeypot }),
  });
}

// What the browser build of Next throws: an APIError from another copy of
// better-auth, so instanceof cannot recognise it.
function foreignApiError(code: string): Error {
  const error = new Error("Invalid token");
  error.name = "APIError";
  return Object.assign(error, { statusCode: 400, body: { code } });
}

beforeEach(() => {
  resetPassword.mockReset();
  vi.stubEnv("TURNSTILE_SITE_KEY", "");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
});

test("a good post resets the password with the token", async () => {
  resetPassword.mockResolvedValue(undefined);

  const response = await POST(request());

  expect(response.status).toBe(200);
  expect(resetPassword).toHaveBeenCalledWith({ body: { token: "abc", newPassword: "new-password-2" } });
});

test("an error from another copy of better-auth still gives its code and the text to show", async () => {
  resetPassword.mockRejectedValue(foreignApiError("INVALID_TOKEN"));

  const response = await POST(request());

  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code: "INVALID_TOKEN", error: "This link is not valid or has expired." });
});

test("a short password shows under the password field", async () => {
  resetPassword.mockRejectedValue(foreignApiError("PASSWORD_TOO_SHORT"));

  const response = await POST(request({ newPassword: "short", confirm: "short" }));

  expect((await response.json()).fieldErrors).toEqual({ newPassword: "The password must have at least 8 characters." });
});

test("two passwords that differ show under the confirm field, and nothing resets", async () => {
  const response = await POST(request({ confirm: "different-3" }));

  expect(response.status).toBe(400);
  expect((await response.json()).fieldErrors).toEqual({ confirm: "The two passwords do not match." });
  expect(resetPassword).not.toHaveBeenCalled();
});

test("a filled honeypot gets success and nothing resets", async () => {
  const response = await POST(request({}, "bot"));

  expect(await response.json()).toEqual({ ok: true });
  expect(resetPassword).not.toHaveBeenCalled();
});

test("a post that is not JSON gives 400", async () => {
  const response = await POST(new Request("http://localhost/api/auth/reset-password", { method: "POST", body: "x" }));

  expect(response.status).toBe(400);
});

test("an unknown failure gives 500", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  resetPassword.mockRejectedValue(new Error("database down"));

  const response = await POST(request());

  expect(response.status).toBe(500);
});
