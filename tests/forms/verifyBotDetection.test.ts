import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { verifyBotDetection } from "NextPress/forms/server/botDetection";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function answer(body: unknown, status = 200) {
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

const FAILED = { ok: false, error: "The bot check failed. Try again." };
const UNREACHABLE = { ok: false, error: "The form could not be sent. Try again later." };

test("without keys every payload passes and nothing is fetched", async () => {
  vi.stubEnv("TURNSTILE_SITE_KEY", "");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");

  expect(await verifyBotDetection({ botToken: "t" })).toEqual({ ok: true });
  expect(fetchMock).not.toHaveBeenCalled();
});

test("with one key only every payload passes and nothing is fetched", async () => {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");

  expect(await verifyBotDetection({})).toEqual({ ok: true });
  expect(fetchMock).not.toHaveBeenCalled();
});

test("with keys, a payload without a token fails and nothing is fetched", async () => {
  expect(await verifyBotDetection({ values: {} })).toEqual(FAILED);
  expect(await verifyBotDetection("text")).toEqual(FAILED);
  expect(await verifyBotDetection({ botToken: "" })).toEqual(FAILED);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a token that Cloudflare accepts passes", async () => {
  answer({ success: true });

  expect(await verifyBotDetection({ botToken: "good" })).toEqual({ ok: true });
});

test("a token that Cloudflare refuses fails", async () => {
  answer({ success: false, "error-codes": ["invalid-input-response"] });

  expect(await verifyBotDetection({ botToken: "bad" })).toEqual(FAILED);
});

test("the request sends the secret key and the token to the siteverify endpoint", async () => {
  answer({ success: true });

  await verifyBotDetection({ botToken: "good" });

  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
  expect(init?.method).toBe("POST");
  expect(JSON.parse(String(init?.body))).toEqual({ secret: "secret-key", response: "good" });
});

test("the request has a time limit, so a hung Cloudflare cannot hang the submit", async () => {
  answer({ success: true });

  await verifyBotDetection({ botToken: "good" });

  expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
});

test("a request that times out fails by default and passes with failOpen", async () => {
  fetchMock.mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));

  expect(await verifyBotDetection({ botToken: "t" })).toEqual(UNREACHABLE);
  expect(await verifyBotDetection({ botToken: "t" }, { failOpen: true })).toEqual({ ok: true });
});

test("a network error fails by default and passes with failOpen", async () => {
  fetchMock.mockRejectedValue(new Error("offline"));

  expect(await verifyBotDetection({ botToken: "t" })).toEqual(UNREACHABLE);
  expect(await verifyBotDetection({ botToken: "t" }, { failOpen: true })).toEqual({ ok: true });
});

test("an error status fails by default and passes with failOpen", async () => {
  answer({}, 500);

  expect(await verifyBotDetection({ botToken: "t" })).toEqual(UNREACHABLE);
  expect(await verifyBotDetection({ botToken: "t" }, { failOpen: true })).toEqual({ ok: true });
});

// A fresh module for each, because the warning is logged once per process.
async function freshVerify() {
  vi.resetModules();
  const botDetection = await import("NextPress/forms/server/botDetection");
  return botDetection.verifyBotDetection;
}

test("a Cloudflare test key in production logs one warning", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "1x0000000000000000000000000000000AA");
  answer({ success: true });
  const verify = await freshVerify();

  await verify({ botToken: "t" });
  await verify({ botToken: "t" });

  expect(console.warn).toHaveBeenCalledTimes(1);
  expect(vi.mocked(console.warn).mock.calls[0][0]).toContain("Cloudflare test key");
});

test("a Cloudflare test key outside production logs nothing", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "1x0000000000000000000000000000000AA");
  answer({ success: true });
  const verify = await freshVerify();

  await verify({ botToken: "t" });

  expect(console.warn).not.toHaveBeenCalled();
});

test("a real key in production logs nothing", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("TURNSTILE_SITE_KEY", "0x4AAAAAAABkMYinukE8nzY");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "0x4AAAAAAABkMYinukE8nzYz9fUxUcGhQ00");
  answer({ success: true });
  const verify = await freshVerify();

  await verify({ botToken: "t" });

  expect(console.warn).not.toHaveBeenCalled();
});

test("failOpen does not pass a missing token or a refused token", async () => {
  answer({ success: false });

  expect(await verifyBotDetection({}, { failOpen: true })).toEqual(FAILED);
  expect(await verifyBotDetection({ botToken: "bad" }, { failOpen: true })).toEqual(FAILED);
});
