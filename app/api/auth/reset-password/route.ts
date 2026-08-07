import { PASSWORDS_DIFFER, resetPasswordFields } from "NextPress/authentication/authFormFields";
import { auth } from "NextPress/authentication/auth";
import { checkNpFormSubmission, type NpFormCheck } from "NextPress/forms/server/checkNpFormSubmission";
import { hashedClientIp } from "NextPress/rate-limit/hashedClientIp";
import { rateLimitedResponse } from "NextPress/rate-limit/rateLimitedResponse";
import { clearRateLimit } from "NextPress/rate-limit/hitRateLimit";

// The post has a token, not an email, so the limit is per IP only. A changed password clears it.
async function ipKey(): Promise<string> {
  return `resetPassword:${await hashedClientIp()}`;
}

const DEAD_LINK = "This link is not valid or has expired.";
const SHORT_PASSWORD = "The password must have at least 8 characters.";

// The posted token replaces the empty default of the hidden field.
const SERVER_FIELDS = resetPasswordFields("");

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

// By name, not instanceof: Next loads better-auth more than once, so the thrown
// APIError can come from another copy.
function resetFailure(error: unknown): Response | undefined {
  if (!(error instanceof Error) || error.name !== "APIError") return undefined;

  const body = (error as { body?: { code?: unknown } }).body;
  const code = typeof body?.code === "string" ? body.code : "BAD_REQUEST";
  if (code === "INVALID_TOKEN") return json({ ok: false, error: DEAD_LINK, code }, 400);
  if (code === "PASSWORD_TOO_SHORT") return json({ ok: false, fieldErrors: { newPassword: SHORT_PASSWORD }, code }, 400);
  return json({ ok: false, error: error.message, code }, 400);
}

// A bot gets the normal answer and no change.
function refusal(checked: Exclude<NpFormCheck, { accepted: true }>): Response {
  if (checked.failReason === "honeypot") return json(checked.result, 200);
  if (checked.failReason === "rateLimit") return rateLimitedResponse(checked.result, checked.retryAfterSeconds);
  return json(checked.result, 400);
}

export async function POST(request: Request): Promise<Response> {
  const payload: unknown = await request.json().catch(() => undefined);
  const countKey = await ipKey();
  const rateLimits = [{ countKey, maxCount: 10, windowSeconds: 10 * 60 }];
  const checked = await checkNpFormSubmission({ fields: SERVER_FIELDS }, payload, { rateLimits, botCheck: true });
  if (!checked.accepted) return refusal(checked);

  const token = String(checked.values.token);
  const newPassword = String(checked.values.newPassword);

  if (token === "") return json({ ok: false, error: DEAD_LINK, code: "INVALID_TOKEN" }, 400);
  if (newPassword !== checked.values.confirm) {
    return json({ ok: false, fieldErrors: { confirm: PASSWORDS_DIFFER } }, 400);
  }

  try {
    await auth.api.resetPassword({ body: { token, newPassword } });
  } catch (error) {
    const failure = resetFailure(error);
    if (failure) return failure;

    console.error("[nextpress] password reset failed", error);
    return json({ ok: false, error: "the request failed" }, 500);
  }

  clearRateLimit(countKey);
  return json({ ok: true }, 200);
}
