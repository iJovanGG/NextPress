import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import { makeSignature } from "better-auth/crypto";
import { LRUCache } from "lru-cache";
import { deleteSessionsForUser } from "NextPress/db/queries/sessions";
import { auth } from "./auth";
import { authConfig } from "./config";
import { recordSessionInvalidation } from "./sessionNotify";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";

// The bound for an invalidation event that never arrives.
const TTL_MS = 60 * 1000;
const MAX_ENTRIES = 20_000;

// Identity only. Capabilities are read from the role registry per call, so an
// addon adding one takes effect on the next request rather than at the TTL.
export interface CachedSession {
  userId: string;
  userRole: string;
}

const store = (nextpressCaches.sessions ??= new LRUCache<string, CachedSession>({
  max: MAX_ENTRIES,
  ttl: TTL_MS,
  // Without this an entry nobody reads again is held until something evicts it,
  // and a visitor who never returns is exactly that.
  ttlAutopurge: true,
  fetchMethod: resolve,
}));

// Rejects on a database failure rather than resolving to an empty entry: an
// outage must not be indistinguishable from a signed-out visitor.
async function resolve(
  cookie: string,
  _stale: CachedSession | undefined,
  options: { options: { ttl?: number } }
): Promise<CachedSession> {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) throw new NoSession(cookie);

  const ttl = ttlFor(session.session.expiresAt);
  if (ttl !== undefined) options.options.ttl = ttl;

  // The session survives: reactivating the addon restores access.
  if (!nextpressRegistries.roles.isActive(session.user.roleName)) throw new NoSession(cookie);

  return { userId: session.user.id, userRole: session.user.roleName };
}

export function ttlFor(expiresAt: Date, now = Date.now()): number | undefined {
  const remaining = expiresAt.getTime() - now;
  return remaining < TTL_MS ? Math.max(remaining, 1) : undefined;
}


class NoSession extends Error {
  constructor(cookie: string) {
    super(`no session for ${cookie.slice(0, 8)}...`);
    this.name = "NoSession";
  }
}

export async function getCachedSession(): Promise<CachedSession | undefined> {
  const cookie = getSessionCookie(await headers());
  if (!cookie) return undefined;

  try {
    return await store.fetch(cookie);
  } catch (error) {
    // By name, not instanceof: this module is evaluated once per graph, so the
    // throw can carry another copy's NoSession.
    if (error instanceof Error && error.name === "NoSession") return undefined;
    throw error;
  }
}

// The entry's key, from the bare token a session holds. better-auth signs
// the cookie on the way out and never splits it on the way in, so the signature
// is recomputed rather than searched for -- makeSignature is deterministic over
// the same secret.
async function keyForToken(token: string): Promise<string> {
  return `${token}.${await makeSignature(token, authConfig().secret)}`;
}

// Call after the session row is deleted; each of these also tells the other instances.
export async function invalidateCookie(cookie: string): Promise<void> {
  store.delete(cookie);
  await recordSessionInvalidation([cookie]);
}

export async function invalidateSessionByToken(token: string): Promise<void> {
  const key = await keyForToken(token);
  store.delete(key);
  await recordSessionInvalidation([key]);
}

export async function invalidateUserSessions(userId: string): Promise<void> {
  const tokens = await deleteSessionsForUser(userId);
  const keys = await Promise.all(tokens.map(keyForToken));

  for (const key of keys) store.delete(key);
  await recordSessionInvalidation(keys);
}

export function clearSessionCache(): void {
  store.clear();
}
