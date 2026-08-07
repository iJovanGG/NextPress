import { BOT_CHECK_FAILED } from "../shared/botDetectionMessages";
import type { SubmitResult } from "../shared/sendSubmission";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// A hung Cloudflare must end in the unreachable branch, not hang the submit.
const SITEVERIFY_TIMEOUT_MS = 5000;

const CHECK_FAILED: SubmitResult = { ok: false, error: BOT_CHECK_FAILED };

const UNREACHABLE: SubmitResult = { ok: false, error: "The form could not be sent. Try again later." };

// Cloudflare's published test keys, for example 1x00000000000000000000AA. Real keys start with 0x4.
const TEST_KEY = /^\dx0+[A-F]{2}$/;

let warnedAboutOneKey = false;
let warnedAboutTestKey = false;

// A test key in production lets every bot pass without an error, so it logs once.
function warnAboutTestKeyInProduction(siteKey: string, secretKey: string): void {
  if (warnedAboutTestKey || process.env.NODE_ENV !== "production") return;
  if (!TEST_KEY.test(siteKey) && !TEST_KEY.test(secretKey)) return;

  warnedAboutTestKey = true;
  console.warn("[nextpress] forms: TURNSTILE_SITE_KEY or TURNSTILE_SECRET_KEY is a Cloudflare test key -- bot detection does not stop bots");
}

// Bot detection works only when both keys are set. One key alone is a setup mistake, so it logs once.
function keysFromEnv(): { siteKey: string; secretKey: string } | undefined {
  const siteKey = process.env.TURNSTILE_SITE_KEY;
  const secretKey = process.env.TURNSTILE_SECRET_KEY;
  if (siteKey && secretKey) {
    warnAboutTestKeyInProduction(siteKey, secretKey);
    return { siteKey, secretKey };
  }

  if ((siteKey || secretKey) && !warnedAboutOneKey) {
    warnedAboutOneKey = true;
    console.warn("[nextpress] forms: only one of TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY is set -- bot detection is off");
  }
  return undefined;
}

// The key that the browser widget needs, or undefined when bot detection is off.
export function botDetectionSiteKey(): string | undefined {
  return keysFromEnv()?.siteKey;
}

function tokenOf(payload: unknown): string | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  const { botToken } = payload as { botToken?: unknown };
  return typeof botToken === "string" && botToken !== "" ? botToken : undefined;
}

async function askCloudflare(secret: string, token: string): Promise<boolean> {
  const response = await fetch(SITEVERIFY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret, response: token }),
    signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`siteverify answered ${response.status}`);

  const answer = (await response.json()) as { success?: unknown };
  return answer.success === true;
}

// Without both keys every payload passes. `failOpen` accepts a send when Cloudflare cannot be reached, never one without a valid token.
export async function verifyBotDetection(payload: unknown, options: { failOpen?: boolean } = {}): Promise<SubmitResult> {
  const keys = keysFromEnv();
  if (!keys) return { ok: true };

  const token = tokenOf(payload);
  if (!token) return CHECK_FAILED;

  try {
    const accepted = await askCloudflare(keys.secretKey, token);
    return accepted ? { ok: true } : CHECK_FAILED;
  } catch (error) {
    console.error("[nextpress] forms: the bot check could not reach Cloudflare", error);
    return options.failOpen ? { ok: true } : UNREACHABLE;
  }
}
