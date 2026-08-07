import nodemailer from "nodemailer";
import { hashPassword } from "better-auth/crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, testDb, truncateAll } from "../client";
import { CORE_DIR } from "../../tests/helpers/testAddon";
import { CORE_KEY } from "NextPress/addons/types";
import { CORE_MAIL_TEMPLATES } from "NextPress/mail/coreMailTemplates";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The cookie of the person who signed in with the old password.
const request = vi.hoisted(() => ({ cookie: "" }));

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(request.cookie ? { cookie: request.cookie } : {}),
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
const { getCachedSession } = await import("NextPress/authentication/sessionCache");
const { insertUserWithPassword } = await import("NextPress/db/queries/users");
const { session } = await import("NextPress/db/schema/auth");

const EMAIL = "ann@test.local";
let userId = "";

async function storedSessionCount(): Promise<number> {
  const stored = await testDb.select({ id: session.id }).from(session).where(eq(session.userId, userId));
  return stored.length;
}

function post(path: string, fields: Record<string, string>): Request {
  // The reset form sends the confirmation next to the new password.
  const values = { confirm: fields.newPassword, ...fields };
  return new Request(`http://localhost/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ values, honeypot: "" }),
  });
}

async function signInWithOldPassword(): Promise<string> {
  const response = await auth.api.signInEmail({
    body: { email: EMAIL, password: "old-password-1" },
    headers: new Headers(),
    asResponse: true,
  });
  return response.headers.get("set-cookie")!.split(";")[0];
}

async function resetWithMailedToken(): Promise<void> {
  await requestReset(post("request-password-reset", { email: EMAIL }));
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0));
  const token = decodeURIComponent(sent.at(-1)!.text.match(/token=([^\s]+)/)![1]);
  await resetPassword(post("reset-password", { token, newPassword: "new-password-2" }));
}

beforeAll(() => {
  vi.spyOn(nextpressRegistries.roles, "isActive").mockReturnValue(true);
  nextpressRegistries.mail.register({
    key: CORE_KEY,
    name: CORE_KEY,
    type: "core",
    dir: CORE_DIR,
    manifest: { name: CORE_KEY, mailTemplates: CORE_MAIL_TEMPLATES },
  });
});

beforeEach(async () => {
  await truncateAll();
  sent.length = 0;
  request.cookie = "";
  userId = await insertUserWithPassword({
    name: "Ann",
    email: EMAIL,
    passwordHash: await hashPassword("old-password-1"),
    roleName: "admin",
  });
});

afterAll(async () => {
  await closeTestDb();
});

test("a reset deletes every session row of the user", async () => {
  await signInWithOldPassword();
  await signInWithOldPassword();
  expect(await storedSessionCount()).toBe(2);

  await resetWithMailedToken();

  expect(await storedSessionCount()).toBe(0);
});

test("a reset stops an old session at once, cache entry included", async () => {
  request.cookie = await signInWithOldPassword();
  expect(await getCachedSession()).toMatchObject({ userId });

  await resetWithMailedToken();

  expect(await getCachedSession()).toBeUndefined();
});
