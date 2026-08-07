import { isRecord } from "NextPress/helpers/isRecord";
import { hitRateLimit } from "NextPress/rate-limit/hitRateLimit";
import { tooManySubmissions } from "NextPress/rate-limit/tooManySubmissions";
import { validateFields } from "../shared/formChecks";
import type { FormField } from "../shared/formTypes";
import type { SubmitResult } from "../shared/sendSubmission";
import { verifyBotDetection } from "./botDetection";

export interface CheckNpFormOptions {
  honeypot?: { onTrap?: () => SubmitResult };
  rateLimits?: readonly RateLimitRule[];
  botCheck?: boolean | BotCheckOptions;
}

// Allowed while fewer than `maxCount` hits of `countKey` fall in `windowSeconds`.
export interface RateLimitRule {
  countKey: string;
  maxCount: number;
  windowSeconds: number;
  onRateLimitHit?: (retryAfterSeconds: number) => SubmitResult;
}

// `failOpen` accepts the post when Cloudflare cannot be reached.
export interface BotCheckOptions {
  failOpen?: boolean;
  onFail?: () => SubmitResult;
}

// Accepted: the checked values to store. Refused: why, and the result to return to the form.
export type NpFormCheck =
  | { accepted: true; values: Record<string, unknown> }
  | { accepted: false; failReason: "rateLimit"; retryAfterSeconds: number; result: SubmitResult }
  | { accepted: false; failReason: "honeypot" | "botCheck" | "invalidPayload" | "fieldErrors"; result: SubmitResult };

const INVALID_PAYLOAD: SubmitResult = { ok: false, error: "The form could not be sent." };

// A bot learns nothing from a fake success.
function fakeSuccess(): SubmitResult {
  return { ok: true };
}

interface RateLimitBlock {
  rule: RateLimitRule;
  retryAfterSeconds: number;
}

// Every rule counts the hit. The block with the longest wait wins.
function longestRateLimitBlock(rules: readonly RateLimitRule[]): RateLimitBlock | undefined {
  let longest: RateLimitBlock | undefined;
  for (const rule of rules) {
    const hit = hitRateLimit(rule.countKey, rule.maxCount, rule.windowSeconds);
    if (hit.allowed) continue;
    if (!longest || hit.retryAfterSeconds > longest.retryAfterSeconds) longest = { rule, retryAfterSeconds: hit.retryAfterSeconds };
  }
  return longest;
}

function botCheckOptionsOf(botCheck: true | BotCheckOptions): BotCheckOptions {
  return botCheck === true ? {} : botCheck;
}

// Without `onFail`, the answer is the result of the bot detection.
async function botCheckFailure(payload: Record<string, unknown>, options: BotCheckOptions): Promise<SubmitResult | undefined> {
  const botResult = await verifyBotDetection(payload, { failOpen: options.failOpen });
  if (botResult.ok) return undefined;
  return options.onFail ? options.onFail() : botResult;
}

// The check of a payload from NextpressForm, in this order: honeypot, rate limits, bot check, fields. `botCheck` is off by default.
// A missing honeypot field is a bot too: NextpressForm always sends "". A trapped post does not count against the limits.
export async function checkNpFormSubmission(
  form: { fields: readonly FormField[] },
  payload: unknown,
  options: CheckNpFormOptions = {}
): Promise<NpFormCheck> {
  if (!isRecord(payload)) return { accepted: false, failReason: "invalidPayload", result: INVALID_PAYLOAD };

  if (payload.honeypot !== "") {
    const onTrap = options.honeypot?.onTrap ?? fakeSuccess;
    return { accepted: false, failReason: "honeypot", result: onTrap() };
  }

  const block = longestRateLimitBlock(options.rateLimits ?? []);
  if (block) {
    const onRateLimitHit = block.rule.onRateLimitHit ?? tooManySubmissions;
    const { retryAfterSeconds } = block;
    return { accepted: false, failReason: "rateLimit", retryAfterSeconds, result: onRateLimitHit(retryAfterSeconds) };
  }

  if (options.botCheck) {
    const botFailure = await botCheckFailure(payload, botCheckOptionsOf(options.botCheck));
    if (botFailure) return { accepted: false, failReason: "botCheck", result: botFailure };
  }

  const { values, fieldErrors } = validateFields(form, payload.values, { timeZone: payload.timeZone });
  if (Object.keys(fieldErrors).length > 0) {
    return { accepted: false, failReason: "fieldErrors", result: { ok: false, fieldErrors } };
  }

  return { accepted: true, values };
}
