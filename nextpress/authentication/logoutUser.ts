import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import { auth } from "./auth";
import { invalidateCookie } from "./sessionCache";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";


export async function logoutUser(): Promise<Response> {
  const requestHeaders = await headers();

  const cookie = getSessionCookie(requestHeaders);

  const response = await auth.api.signOut({
    headers: requestHeaders,
    asResponse: true,
  });

  if (cookie) await invalidateCookie(cookie);
  return response;
}

// Ends the session of a user whose role is no longer declared.
export async function signOutIfRoleInvalid(): Promise<Response | undefined> {
  const requestHeaders = await headers();
  if (!getSessionCookie(requestHeaders)) return undefined;

  // Not the cache: it refuses this session, so it would report nobody.
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return undefined;

  if (nextpressRegistries.roles.isActive(session.user.roleName)) return undefined;

  return auth.api.signOut({ headers: requestHeaders, asResponse: true });
}
