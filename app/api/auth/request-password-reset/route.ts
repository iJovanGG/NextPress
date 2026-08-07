import { REQUEST_RESET_FIELDS } from "NextPress/authentication/authFormFields";
import { auth } from "NextPress/authentication/auth";
import { hashedEmailOf } from "NextPress/authentication/hashedEmailOf";
import { checkNpFormSubmission, type NpFormCheck, type RateLimitRule } from "NextPress/forms/server/checkNpFormSubmission";
import { hashedClientIp } from "NextPress/rate-limit/hashedClientIp";
import { rateLimitedResponse } from "NextPress/rate-limit/rateLimitedResponse";

// Hand-written like the login route, so the better-auth catch-all stays
// unmounted. Every email gets the same answer: a different one would confirm
// which emails hold an account.

const WINDOW_SECONDS = 15 * 60;

// The email limit stops a flood of mails to one person. The answer is the same for every email, so no count clears.
async function requestLimits(payload: unknown): Promise<RateLimitRule[]> {
  const ip = await hashedClientIp();
  return [
    { countKey: `requestPasswordReset:email:${hashedEmailOf(payload)}`, maxCount: 3, windowSeconds: WINDOW_SECONDS },
    { countKey: `requestPasswordReset:ip:${ip}`, maxCount: 10, windowSeconds: WINDOW_SECONDS },
  ];
}

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

// A bot gets the normal answer and no mail.
function refusal(checked: Exclude<NpFormCheck, { accepted: true }>): Response {
  if (checked.failReason === "honeypot") return json(checked.result, 200);
  if (checked.failReason === "rateLimit") return rateLimitedResponse(checked.result, checked.retryAfterSeconds);
  return json(checked.result, 400);
}

export async function POST(request: Request): Promise<Response> {
  const payload: unknown = await request.json().catch(() => undefined);
  const rateLimits = await requestLimits(payload);
  const checked = await checkNpFormSubmission({ fields: REQUEST_RESET_FIELDS }, payload, { rateLimits, botCheck: true });
  if (!checked.accepted) return refusal(checked);

  try {
    await auth.api.requestPasswordReset({ body: { email: String(checked.values.email).trim() } });
  } catch (error) {
    console.error("[nextpress] password reset request failed", error);
  }

  return json({ ok: true }, 200);
}
