import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { storedField } from "NextPress/forms/shared/storedFields";
import type { CheckNpFormOptions } from "NextPress/forms/server/checkNpFormSubmission";

const verifyBotDetection = vi.fn();

vi.mock("NextPress/forms/server/botDetection", () => ({
  verifyBotDetection: (...args: unknown[]) => verifyBotDetection(...args),
}));

const { checkNpFormSubmission } = await import("NextPress/forms/server/checkNpFormSubmission");

const TEXT = storedField({ control: { type: "text", name: "name", required: true } });
const DATETIME = storedField({ control: { type: "datetime", name: "start" } });

function payload(extra: Record<string, unknown> = {}) {
  return { values: { name: "Ann" }, honeypot: "", ...extra };
}

beforeEach(() => {
  verifyBotDetection.mockReset().mockResolvedValue({ ok: true });
});

test("a valid payload is accepted with its checked values", async () => {
  const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload({ values: { name: "Ann", extra: 1 } }));

  expect(checked).toEqual({ accepted: true, values: { name: "Ann" } });
});

test("no bot check runs by default", async () => {
  await checkNpFormSubmission({ fields: [TEXT] }, payload());

  expect(verifyBotDetection).not.toHaveBeenCalled();
});

test("botCheck passes the payload to the bot check, and failOpen is not set by default", async () => {
  await checkNpFormSubmission({ fields: [TEXT] }, payload({ botToken: "t" }), { botCheck: true });

  expect(verifyBotDetection).toHaveBeenCalledWith(expect.objectContaining({ botToken: "t" }), { failOpen: undefined });
});

test("failOpen goes to the bot check", async () => {
  await checkNpFormSubmission({ fields: [TEXT] }, payload(), { botCheck: { failOpen: true } });

  expect(verifyBotDetection).toHaveBeenCalledWith(expect.anything(), { failOpen: true });
});

test("onFail gives the bot check answer", async () => {
  verifyBotDetection.mockResolvedValue({ ok: false, error: "x" });
  const onFail = () => ({ ok: false as const, error: "Are you a robot?" });

  const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload(), { botCheck: { onFail } });

  expect(checked).toEqual({ accepted: false, failReason: "botCheck", result: { ok: false, error: "Are you a robot?" } });
});

test("botCheck false runs no bot check", async () => {
  await checkNpFormSubmission({ fields: [TEXT] }, payload(), { botCheck: false });

  expect(verifyBotDetection).not.toHaveBeenCalled();
});

test("a failed bot check refuses the payload with the failure", async () => {
  verifyBotDetection.mockResolvedValue({ ok: false, error: "The bot check failed. Try again." });

  const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload(), { botCheck: true });

  expect(checked).toEqual({ accepted: false, failReason: "botCheck", result: { ok: false, error: "The bot check failed. Try again." } });
});

test("a field problem refuses the payload with the field errors", async () => {
  const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload({ values: {} }));

  expect(checked).toEqual({
    accepted: false,
    failReason: "fieldErrors",
    result: { ok: false, fieldErrors: { name: "This field is required." } },
  });
});

test("the bot check runs before the field check", async () => {
  verifyBotDetection.mockResolvedValue({ ok: false, error: "x" });

  const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload({ values: {} }), { botCheck: true });

  expect(checked).toEqual({ accepted: false, failReason: "botCheck", result: { ok: false, error: "x" } });
});

test("a datetime value becomes the UTC instant of the payload time zone", async () => {
  const checked = await checkNpFormSubmission(
    { fields: [DATETIME] },
    payload({ values: { start: "2026-11-26T15:00" }, timeZone: "UTC" })
  );

  expect(checked).toEqual({ accepted: true, values: { start: "2026-11-26T15:00:00.000Z" } });
});

test("a payload that is not an object is refused", async () => {
  const checked = await checkNpFormSubmission({ fields: [TEXT] }, null);

  expect(checked).toEqual({ accepted: false, failReason: "invalidPayload", result: { ok: false, error: "The form could not be sent." } });
});

test("a filled honeypot fails with a fake success", async () => {
  const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload({ honeypot: "bot" }));

  expect(checked).toEqual({ accepted: false, failReason: "honeypot", result: { ok: true } });
});

test("a missing honeypot field is a bot", async () => {
  const checked = await checkNpFormSubmission({ fields: [TEXT] }, { values: { name: "Ann" } });

  expect(checked).toEqual({ accepted: false, failReason: "honeypot", result: { ok: true } });
});

test("onTrap gives the honeypot answer", async () => {
  const onTrap = () => ({ ok: false as const, error: "Invalid email or password." });

  const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload({ honeypot: "bot" }), { honeypot: { onTrap } });

  expect(checked).toEqual({ accepted: false, failReason: "honeypot", result: { ok: false, error: "Invalid email or password." } });
});

test("the honeypot runs before the bot check", async () => {
  verifyBotDetection.mockResolvedValue({ ok: false, error: "x" });

  const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload({ honeypot: "bot" }), { botCheck: true });

  expect(checked).toMatchObject({ failReason: "honeypot" });
});

// The counts are shared, so each test has its own keys.
let keyRun = 0;
function uniqueKey(name: string): string {
  keyRun += 1;
  return `checkNpForm:${name}:${keyRun}`;
}

describe("rate limits", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // One hit, then 10 seconds: a rule of 1 per 60 seconds waits 110 seconds.
  async function fillAndWait(rateLimits: CheckNpFormOptions["rateLimits"]) {
    await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits });
    vi.advanceTimersByTime(10_000);
  }

  test("a rule that is full fails with the wait time and the default answer", async () => {
    const rateLimits = [{ countKey: uniqueKey("one"), maxCount: 1, windowSeconds: 60 }];
    await fillAndWait(rateLimits);

    const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits });

    expect(checked).toEqual({
      accepted: false,
      failReason: "rateLimit",
      retryAfterSeconds: 110,
      result: { ok: false, error: "Too many submissions. Try again in 2 minutes." },
    });
  });

  test("the rule with the longest wait gives the wait and the answer", async () => {
    const rateLimits = [
      { countKey: uniqueKey("short"), maxCount: 1, windowSeconds: 60, onRateLimitHit: (seconds: number) => ({ ok: false as const, error: `short ${seconds}` }) },
      { countKey: uniqueKey("long"), maxCount: 1, windowSeconds: 600, onRateLimitHit: (seconds: number) => ({ ok: false as const, error: `long ${seconds}` }) },
    ];
    await fillAndWait(rateLimits);

    const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits });

    expect(checked).toEqual({ accepted: false, failReason: "rateLimit", retryAfterSeconds: 1190, result: { ok: false, error: "long 1190" } });
  });

  test("a rule counts the hit when another rule blocks", async () => {
    const full = { countKey: uniqueKey("full"), maxCount: 1, windowSeconds: 60 };
    const roomy = { countKey: uniqueKey("roomy"), maxCount: 2, windowSeconds: 60 };
    await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits: [full] });
    await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits: [full, roomy] });

    const second = await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits: [roomy] });
    const third = await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits: [roomy] });

    expect(second).toMatchObject({ accepted: true });
    expect(third).toMatchObject({ failReason: "rateLimit" });
  });

  test("a post that fails the bot check or the fields still counts", async () => {
    const rule = { countKey: uniqueKey("later"), maxCount: 2, windowSeconds: 60 };
    verifyBotDetection.mockResolvedValueOnce({ ok: false, error: "x" });
    await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits: [rule], botCheck: true });
    await checkNpFormSubmission({ fields: [TEXT] }, payload({ values: {} }), { rateLimits: [rule] });

    const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits: [rule] });

    expect(checked).toMatchObject({ failReason: "rateLimit" });
  });

  test("a trapped post does not count", async () => {
    const rateLimits = [{ countKey: uniqueKey("trap"), maxCount: 1, windowSeconds: 60 }];
    await checkNpFormSubmission({ fields: [TEXT] }, payload({ honeypot: "bot" }), { rateLimits });

    const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits });

    expect(checked).toMatchObject({ accepted: true });
  });

  test("a blocked post with field errors fails with the rate limit", async () => {
    const rateLimits = [{ countKey: uniqueKey("fields"), maxCount: 1, windowSeconds: 60 }];
    await fillAndWait(rateLimits);

    const checked = await checkNpFormSubmission({ fields: [TEXT] }, payload({ values: {} }), { rateLimits });

    expect(checked).toMatchObject({ failReason: "rateLimit" });
  });

  test("a blocked post skips the bot check", async () => {
    const rateLimits = [{ countKey: uniqueKey("skip"), maxCount: 1, windowSeconds: 60 }];
    await fillAndWait(rateLimits);
    verifyBotDetection.mockClear();

    await checkNpFormSubmission({ fields: [TEXT] }, payload(), { rateLimits, botCheck: true });

    expect(verifyBotDetection).not.toHaveBeenCalled();
  });
});

test("factory fields give the same result as plain fields", async () => {
  const { textControl } = await import("NextPress/components/input-controls/factory/textControl");
  const { numberControl } = await import("NextPress/components/input-controls/factory/numberControl");
  const factory = [
    { control: textControl({ name: "name", required: true }) },
    { control: numberControl({ name: "age" }) },
  ] as never;

  expect(await checkNpFormSubmission({ fields: factory }, payload({ values: { name: "Ann" } }))).toEqual({
    accepted: true,
    values: { name: "Ann", age: null },
  });
  expect(await checkNpFormSubmission({ fields: factory }, payload({ values: {} }))).toEqual({
    accepted: false,
    failReason: "fieldErrors",
    result: { ok: false, fieldErrors: { name: "This field is required." } },
  });
});
