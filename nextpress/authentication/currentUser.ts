import { cache } from "react";
import { getCachedSession, type CachedSession } from "./sessionCache";

export type { CachedSession };

// Two layers, both earning their place: cache() dedupes within a render pass
// without touching the cookie cache, which in turn spares the database lookup
// across requests. cache() no-ops in route handlers, where the cookie cache is
// the only one that helps.
export const currentUser = cache(async function currentUser(): Promise<
  CachedSession | undefined
> {
  return getCachedSession();
});

// For a gate that only asks whether anyone is signed in, so the call site does
// not read as fetching a user it then throws away. Shares currentUser's cache,
// making it free once either has run.
export async function isLoggedIn(): Promise<boolean> {
  return (await currentUser()) !== undefined;
}

// For admin-only call sites, where a missing session is a bug or an attack
// rather than an expected outcome -- so it throws instead of returning
// undefined, and the caller does not get to forget the check.
export async function requireUser(): Promise<CachedSession> {
  const user = await currentUser();
  if (!user) throw new Error("[nextpress] not authenticated");
  return user;
}
