import { afterEach, beforeEach, expect, test, vi } from "vitest";

const loginUser = vi.hoisted(() => vi.fn());
const requestPasswordReset = vi.hoisted(() => vi.fn());
const resetPassword = vi.hoisted(() => vi.fn());
const clientIp = vi.hoisted(() => ({ value: "203.0.113.1" }));

vi.mock("NextPress/authentication/loginUser", () => ({ loginUser }));
vi.mock("NextPress/authentication/logoutUser", () => ({ signOutIfRoleInvalid: async () => undefined }));
vi.mock("NextPress/authentication/auth", () => ({ auth: { api: { requestPasswordReset, resetPassword } } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "cf-connecting-ip": clientIp.value }),
}));

const login = await import("../../app/api/auth/login/route");
const requestReset = await import("../../app/api/auth/request-password-reset/route");
const reset = await import("../../app/api/auth/reset-password/route");

// The counts are shared, so each test has its own IPs and emails.
let run = 0;
let email = "";

function useIp(visitorNumber: number) {
  clientIp.value = `10.${run}.0.${visitorNumber}`;
}

function post(url: string, values: Record<string, unknown>, extra: Record<string, unknown> = {}): Request {
  return new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ values, honeypot: "", ...extra }),
  });
}

function loginPost(loginEmail = email, extra: Record<string, unknown> = {}) {
  return post("/api/auth/login", { email: loginEmail, password: "secret-1" }, extra);
}

function requestPost(requestEmail = email, extra: Record<string, unknown> = {}) {
  return post("/api/auth/request-password-reset", { email: requestEmail }, extra);
}

function resetPost() {
  return post("/api/auth/reset-password", { token: "abc", newPassword: "new-password-2", confirm: "new-password-2" });
}

function otherEmail(index: number): string {
  return `user${index}-${run}@test.local`;
}

async function loginStatus(loginEmail = email): Promise<number> {
  return (await login.POST(loginPost(loginEmail))).status;
}

async function failLogins(times: number, loginEmail = email) {
  for (let tries = 0; tries < times; tries++) await login.POST(loginPost(loginEmail));
}

function loginFails() {
  loginUser.mockResolvedValue(new Response(null, { status: 401 }));
}

function loginWorks() {
  loginUser.mockResolvedValue(new Response("{}", { status: 200 }));
}

function apiError(code: string): Error {
  return Object.assign(new Error(code), { name: "APIError", body: { code } });
}

beforeEach(() => {
  run += 1;
  email = `ann-${run}@test.local`;
  useIp(1);
  loginUser.mockReset();
  requestPasswordReset.mockReset();
  resetPassword.mockReset();
  vi.stubEnv("TURNSTILE_SITE_KEY", "");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function stubCloudflare(success: boolean) {
  vi.stubEnv("TURNSTILE_SITE_KEY", "site");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ success })));
}

// The login: one IP and one email

test("the 6th try of one IP for one email in 15 minutes gets 429 with a wait time, and no login runs", async () => {
  loginFails();

  for (let tries = 0; tries < 5; tries++) expect(await loginStatus()).toBe(401);
  const blocked = await login.POST(loginPost());

  expect(blocked.status).toBe(429);
  expect((await blocked.json()).error).toMatch(/^Too many submissions\. Try again in \d+ minutes?\.$/);
  expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  expect(loginUser).toHaveBeenCalledTimes(5);
});

test("another user behind the same IP is not blocked", async () => {
  loginFails();
  await failLogins(6);

  expect(await loginStatus(otherEmail(1))).toBe(401);
});

test("the case and the spaces of the email do not make a new count", async () => {
  loginFails();
  await failLogins(5);

  expect(await loginStatus(`  ${email.toUpperCase()} `)).toBe(429);
});

test("a good login clears the count of its IP and email", async () => {
  loginFails();
  await failLogins(4);
  loginWorks();
  expect(await loginStatus()).toBe(200);

  loginFails();
  for (let tries = 0; tries < 5; tries++) expect(await loginStatus()).toBe(401);
  expect(await loginStatus()).toBe(429);
});

// The login: one email from many IPs

test("the 21st try for one email in an hour gets 429, also from a new IP", async () => {
  loginFails();
  for (let visitor = 1; visitor <= 5; visitor++) {
    useIp(visitor);
    await failLogins(4);
  }

  useIp(6);
  expect(await loginStatus()).toBe(429);
});

test("a good login clears the count of its email", async () => {
  loginFails();
  for (let visitor = 1; visitor <= 5; visitor++) {
    useIp(visitor);
    await failLogins(3);
  }
  useIp(6);
  loginWorks();
  expect(await loginStatus()).toBe(200);

  loginFails();
  for (let visitor = 7; visitor <= 11; visitor++) {
    useIp(visitor);
    await failLogins(4);
  }
  useIp(12);
  expect(await loginStatus()).toBe(429);
});

// The login: one IP for many emails

test("the 101st try of one IP in an hour gets 429, also for a new email", async () => {
  loginFails();
  for (let index = 0; index < 100; index++) await failLogins(1, otherEmail(index));

  expect(await loginStatus(otherEmail(100))).toBe(429);
});

test("a good login does not clear the count of its IP", async () => {
  loginFails();
  for (let index = 0; index < 99; index++) await failLogins(1, otherEmail(index));
  loginWorks();
  expect(await loginStatus()).toBe(200);

  expect(await loginStatus(otherEmail(100))).toBe(429);
});

// The login: the other checks

test("a filled honeypot gets the answer of a wrong password and no login runs", async () => {
  const response = await login.POST(loginPost(email, { honeypot: "bot" }));

  expect(response.status).toBe(401);
  expect(loginUser).not.toHaveBeenCalled();
});

test("a good login sets the cookie and answers ok", async () => {
  loginUser.mockResolvedValue(new Response("{}", { status: 200, headers: { "set-cookie": "session=1" } }));

  const response = await login.POST(loginPost());

  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toBe("session=1");
  expect(await response.json()).toEqual({ ok: true });
});

test("an email that is not an email shows under the email field, and no login runs", async () => {
  const response = await login.POST(loginPost("no"));

  expect(response.status).toBe(400);
  expect((await response.json()).fieldErrors).toEqual({ email: "Must be an email address." });
  expect(loginUser).not.toHaveBeenCalled();
});

test("with the bot keys set, a login without a valid token is refused and no login runs", async () => {
  stubCloudflare(false);

  const response = await login.POST(loginPost(email, { botToken: "bad" }));

  expect(response.status).toBe(400);
  expect(loginUser).not.toHaveBeenCalled();
});

test("with the bot keys set, a valid token lets the login run", async () => {
  stubCloudflare(true);
  loginWorks();

  const response = await login.POST(loginPost(email, { botToken: "good" }));

  expect(response.status).toBe(200);
  expect(loginUser).toHaveBeenCalledWith(email, "secret-1");
});

// The reset request

test("the 4th reset request for one email in 15 minutes gets 429, also from a new IP, and no mail goes out for it", async () => {
  requestPasswordReset.mockResolvedValue(undefined);
  for (let visitor = 1; visitor <= 3; visitor++) {
    useIp(visitor);
    expect((await requestReset.POST(requestPost())).status).toBe(200);
  }

  useIp(4);
  expect((await requestReset.POST(requestPost())).status).toBe(429);
  expect(requestPasswordReset).toHaveBeenCalledTimes(3);
});

test("the 11th reset request of one IP gets 429, also for a new email", async () => {
  requestPasswordReset.mockResolvedValue(undefined);
  for (let index = 0; index < 10; index++) expect((await requestReset.POST(requestPost(otherEmail(index)))).status).toBe(200);

  expect((await requestReset.POST(requestPost(otherEmail(10)))).status).toBe(429);
});

test("a filled honeypot gets the normal answer and no mail goes out", async () => {
  const response = await requestReset.POST(requestPost(email, { honeypot: "bot" }));

  expect(await response.json()).toEqual({ ok: true });
  expect(requestPasswordReset).not.toHaveBeenCalled();
});

test("the reset request limits do not use up the login limits", async () => {
  requestPasswordReset.mockResolvedValue(undefined);
  loginFails();
  for (let tries = 0; tries < 11; tries++) await requestReset.POST(requestPost());

  expect(await loginStatus()).toBe(401);
});

// The new password

test("the 11th failed new password try of one IP gets 429", async () => {
  resetPassword.mockRejectedValue(apiError("INVALID_TOKEN"));

  for (let tries = 0; tries < 10; tries++) expect((await reset.POST(resetPost())).status).toBe(400);

  expect((await reset.POST(resetPost())).status).toBe(429);
  expect(resetPassword).toHaveBeenCalledTimes(10);
});

test("a changed password clears the count of its IP", async () => {
  resetPassword.mockRejectedValue(apiError("INVALID_TOKEN"));
  for (let tries = 0; tries < 9; tries++) await reset.POST(resetPost());
  resetPassword.mockResolvedValueOnce(undefined);
  expect((await reset.POST(resetPost())).status).toBe(200);

  for (let tries = 0; tries < 10; tries++) expect((await reset.POST(resetPost())).status).toBe(400);
  expect((await reset.POST(resetPost())).status).toBe(429);
});
