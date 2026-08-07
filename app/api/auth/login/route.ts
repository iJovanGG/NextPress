import { LOGIN_FIELDS } from "NextPress/authentication/authFormFields";
import { hashedEmailOf } from "NextPress/authentication/hashedEmailOf";
import { loginUser } from "NextPress/authentication/loginUser";
import { signOutIfRoleInvalid } from "NextPress/authentication/logoutUser";
import { checkNpFormSubmission, type NpFormCheck, type RateLimitRule } from "NextPress/forms/server/checkNpFormSubmission";
import { hashedClientIp } from "NextPress/rate-limit/hashedClientIp";
import { rateLimitedResponse } from "NextPress/rate-limit/rateLimitedResponse";
import { clearRateLimit } from "NextPress/rate-limit/hitRateLimit";

// Hand-written rather than better-auth's catch-all, which would also publish a
// sign-up endpoint -- see BACKLOG.md. Every try counts against the limits, and a good login clears its own counts.

const HOUR = 60 * 60;

interface LoginKeys {
  // One IP that guesses one account. Users behind one shared IP each have their own count.
  ipAndEmail: string;
  // Many IPs that guess one account.
  email: string;
  // One IP that tries many accounts. A good login does not clear it, so an attacker cannot reset it with an own account.
  ip: string;
}

async function loginKeys(payload: unknown): Promise<LoginKeys> {
  const ip = await hashedClientIp();
  const email = hashedEmailOf(payload);
  return { ipAndEmail: `login:${ip}:${email}`, email: `login:email:${email}`, ip: `login:ip:${ip}` };
}

function loginLimits(keys: LoginKeys): RateLimitRule[] {
  return [
    { countKey: keys.ipAndEmail, maxCount: 5, windowSeconds: 15 * 60 },
    { countKey: keys.email, maxCount: 20, windowSeconds: HOUR },
    { countKey: keys.ip, maxCount: 100, windowSeconds: HOUR },
  ];
}

function clearLoginCounts(keys: LoginKeys): void {
  clearRateLimit(keys.ipAndEmail);
  clearRateLimit(keys.email);
}

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

// One message for a missing user and a wrong password alike: telling them
// apart would confirm which emails hold an account.
const INVALID_LOGIN = { ok: false, error: "Invalid email or password." } as const;

// A bot gets the same answer as a wrong password.
function refusal(checked: Exclude<NpFormCheck, { accepted: true }>): Response {
  if (checked.failReason === "honeypot") return json(checked.result, 401);
  if (checked.failReason === "rateLimit") return rateLimitedResponse(checked.result, checked.retryAfterSeconds);
  return json(checked.result, 400);
}

function invalidLogin(headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(INVALID_LOGIN), {
    status: 401,
    headers: { "content-type": "application/json", ...headers },
  });
}

export async function POST(request: Request): Promise<Response> {
  const payload: unknown = await request.json().catch(() => undefined);
  const keys = await loginKeys(payload);
  const checked = await checkNpFormSubmission({ fields: LOGIN_FIELDS }, payload, {
    honeypot: { onTrap: () => INVALID_LOGIN },
    rateLimits: loginLimits(keys),
    botCheck: true,
  });
  if (!checked.accepted) return refusal(checked);

  const email = String(checked.values.email);
  const password = String(checked.values.password);

  // An ejected user still carries a valid session record; end it.
  const revoked = await signOutIfRoleInvalid().catch((error) => {
    console.error("[nextpress] revoking an invalid-role session failed", error);
    return undefined;
  });

  let result: Response;
  try {
    result = await loginUser(email, password);
  } catch (error) {
    console.error("[nextpress] login failed", error);
    return json({ ok: false, error: "the request failed" }, 500);
  }

  if (!result.ok) return invalidLogin(revoked ? cookieHeaders(revoked) : {});

  clearLoginCounts(keys);

  // better-auth's body carries the session token; only its Set-Cookie is
  // wanted, so the body is replaced rather than forwarded.
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      ...cookieHeaders(result),
    },
  });
}

function cookieHeaders(response: Response): Record<string, string> {
  const setCookie = response.headers.get("set-cookie");
  return setCookie ? { "set-cookie": setCookie } : {};
}
