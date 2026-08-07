import nodemailer from "nodemailer";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";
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

// The mail transport is the boundary: a JSON transport keeps every sent
// message where the test can read it.
const sent: { to: string; text: string }[] = [];
const transport = vi.hoisted(() => ({ fail: false, delayMs: 0 }));

vi.mock("NextPress/mail/transport", () => ({
  createMailTransport: () => {
    const real = nodemailer.createTransport({ jsonTransport: true });
    const sendMail = real.sendMail.bind(real);
    real.sendMail = (async (message: { to: string; text: string }) => {
      if (transport.delayMs) await new Promise((resolve) => setTimeout(resolve, transport.delayMs));
      if (transport.fail) throw new Error("smtp down");
      sent.push({ to: String(message.to), text: message.text });
      return sendMail(message);
    }) as typeof real.sendMail;
    return real;
  },
}));

const { POST } = await import("../../app/api/auth/request-password-reset/route");

function request(fields: Record<string, string>): Request {
  return new Request("http://localhost/api/auth/request-password-reset", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ values: fields, honeypot: "" }),
  });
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
  transport.fail = false;
  transport.delayMs = 0;
  await seedUser("ann");
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await closeTestDb();
});

test("a missing email gives 400", async () => {
  const response = await POST(request({}));

  expect(response.status).toBe(400);
});

test("a known email gets the reset mail with a link to the reset page", async () => {
  const response = await POST(request({ email: "ann@test.local" }));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].to).toBe("ann@test.local");
  expect(sent[0].text).toMatch(/\/reset-password\?token=[\w-]+/);
  expect(sent[0].text).not.toContain("/api/auth/");
});

test("an unknown email gets the same answer and no mail", async () => {
  const response = await POST(request({ email: "nobody@test.local" }));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  expect(sent).toHaveLength(0);
});

test("a mail failure gives the same answer and is logged", async () => {
  transport.fail = true;
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  const response = await POST(request({ email: "ann@test.local" }));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  await vi.waitFor(() => expect(log).toHaveBeenCalled());
});

test("a user with an inactive role still gets the mail", async () => {
  await testDb.$client`update "user" set role_name = 'gone' where id = 'ann'`;

  const response = await POST(request({ email: "ann@test.local" }));

  expect(response.status).toBe(200);
  await vi.waitFor(() => expect(sent).toHaveLength(1));
});

test("a slow mail does not slow the answer, so timing does not show which emails have an account", async () => {
  transport.delayMs = 1500;
  const started = Date.now();

  const response = await POST(request({ email: "ann@test.local" }));

  expect(response.status).toBe(200);
  expect(Date.now() - started).toBeLessThan(1000);
  await vi.waitFor(() => expect(sent).toHaveLength(1), { timeout: 5000 });
});
