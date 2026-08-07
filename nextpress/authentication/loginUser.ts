import { headers } from "next/headers";
import { findUserRoleByEmail } from "NextPress/db/queries/capabilities";
import { auth } from "./auth";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";


// Returns better-auth's own Response so the Set-Cookie header reaches the
// browser untouched. The caller decides what body to send back; it must not
// forward this one, which carries the session token.
export async function loginUser(
  email: string,
  password: string
): Promise<Response> {
  const role = await findUserRoleByEmail(email);
  if (role !== undefined && !nextpressRegistries.roles.isActive(role)) {
    return new Response(null, { status: 401 });
  }

  // Forwarded so the session records the device and IP: better-auth reads
  // both off these headers and stores "" when it has none.
  return auth.api.signInEmail({
    body: { email, password },
    headers: await headers(),
    asResponse: true,
  });
}
