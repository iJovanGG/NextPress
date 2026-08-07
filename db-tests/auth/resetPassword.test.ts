import nodemailer from "nodemailer";
import { hashPassword } from "better-auth/crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";
import { CORE_DIR } from "../../tests/helpers/testAddon";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_MAIL_TEMPLATES } from "NextPress/mail/coreMailTemplates";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("NextPress/site-options/siteOptionsCache", () => ({
  getSiteOption: async () => "Site <no-reply@site.test>",
}));

const sent: { text: string }[] = [];

vi.mock("NextPress/mail/transport", () => ({
  createMailTransport: () => {
    const real = nodemailer.createTransport({ jsonTransport: true });
    const sendMail = real.sendMail.bind(real);
    real.sendMail = (async (message: { text: string }) => {
      sent.push({ text: message.text });
      return sendMail(message);
    }) as typeof real.sendMail;
    return real;
  },
}));

const { POST: requestReset } = await import("../../app/api/auth/request-password-reset/route");
const { POST: resetPassword } = await import("../../app/api/auth/reset-password/route");
const { auth } = await import("NextPress/authentication/auth");
const { insertUserWithPassword } = await import("NextPress/db/queries/users");

const EMAIL = "ann@test.local";
const OLD_PASSWORD = "old-password-1";
const NEW_PASSWORD = "new-password-2";

function post(path: string, fields: Record<string, string>): Request {
  // The reset form sends the confirmation next to the new password.
  const values = { confirm: fields.newPassword, ...fields };
  return new Request(`http://localhost/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ values, honeypot: "" }),
  });
}

// What the user does: ask for a link, then read the token off the mail.
async function tokenFromMail(): Promise<string> {
  await requestReset(post("request-password-reset", { email: EMAIL }));
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0));
  const match = sent.at(-1)?.text.match(/token=([^\s]+)/);
  return decodeURIComponent(match![1]);
}

async function canSignIn(password: string): Promise<boolean> {
  try {
    await auth.api.signInEmail({ body: { email: EMAIL, password }, headers: new Headers() });
    return true;
  } catch {
    return false;
  }
}

beforeAll(() => {
  nextpressRegistries.mail.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, mailTemplates: CORE_MAIL_TEMPLATES },
  });
});

beforeEach(async () => {
  // The tests ask for links for one email, so each test starts with no rate limit counts.
  globalThis.__NEXTPRESS_RATE_LIMITER__ = undefined;
  await truncateAll();
  sent.length = 0;
  await insertUserWithPassword({
    name: "Ann",
    email: EMAIL,
    passwordHash: await hashPassword(OLD_PASSWORD),
    roleName: "admin",
  });
});

afterAll(async () => {
  await closeTestDb();
});

test("a reset sets the new password and the old one stops working", async () => {
  const token = await tokenFromMail();

  const response = await resetPassword(post("reset-password", { token, newPassword: NEW_PASSWORD }));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  expect(await canSignIn(NEW_PASSWORD)).toBe(true);
  expect(await canSignIn(OLD_PASSWORD)).toBe(false);
});

test("a used token fails the second time", async () => {
  const token = await tokenFromMail();
  await resetPassword(post("reset-password", { token, newPassword: NEW_PASSWORD }));

  const response = await resetPassword(post("reset-password", { token, newPassword: "third-password-3" }));

  expect(response.status).toBe(400);
  expect((await response.json()).code).toBe("INVALID_TOKEN");
  expect(await canSignIn(NEW_PASSWORD)).toBe(true);
});

test("a wrong token gives the token code", async () => {
  const response = await resetPassword(post("reset-password", { token: "nope", newPassword: NEW_PASSWORD }));

  expect(response.status).toBe(400);
  expect((await response.json()).code).toBe("INVALID_TOKEN");
});

test("a short password gives the short-password code and changes nothing", async () => {
  const token = await tokenFromMail();

  const response = await resetPassword(post("reset-password", { token, newPassword: "short" }));

  expect(response.status).toBe(400);
  expect((await response.json()).code).toBe("PASSWORD_TOO_SHORT");
  expect(await canSignIn(OLD_PASSWORD)).toBe(true);
});

test("a missing field gives 400", async () => {
  const response = await resetPassword(post("reset-password", { token: "abc" }));

  expect(response.status).toBe(400);
});
