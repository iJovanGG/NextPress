import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "../client";
import { session } from "../schema/auth";

// No token: this feeds a page, and a live session token in the HTML is the
// session.
export interface UserSession {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
}

// Unexpired only. better-auth leaves lapsed rows until its own cleanup, and one
// of those is not somewhere the account is signed in.
export async function listSessionsForUser(
  userId: string
): Promise<UserSession[]> {
  const found = await db
    .select({
      id: session.id,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      expiresAt: session.expiresAt,
    })
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, new Date())))
    .orderBy(desc(session.createdAt));

  return found.map((entry) => ({
    id: entry.id,
    ipAddress: entry.ipAddress,
    userAgent: entry.userAgent,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    expiresAt: entry.expiresAt,
  }));
}

// The tokens of every row deleted, expired ones included: a lapsed row still has
// a cache entry to drop. One statement, so a session made meanwhile is not missed.
export async function deleteSessionsForUser(userId: string): Promise<string[]> {
  const deleted = await db
    .delete(session)
    .where(eq(session.userId, userId))
    .returning({ token: session.token });

  return deleted.map((entry) => entry.token);
}

// The token is the bare one from the cookie, not the signed cookie itself.
export async function findSessionIdByToken(
  token: string
): Promise<string | undefined> {
  const [row] = await db
    .select({ id: session.id })
    .from(session)
    .where(eq(session.token, token))
    .limit(1);

  return row?.id;
}

// Scoped to the owner in the same statement rather than checked around it: a
// read-then-delete races, and a forged id must not delete someone else's row on
// its way to being refused. Returns the token so the caller can drop the cache
// entry.
export async function deleteSessionForUser(
  id: string,
  userId: string
): Promise<{ token: string } | undefined> {
  const [row] = await db
    .delete(session)
    .where(and(eq(session.id, id), eq(session.userId, userId)))
    .returning({ token: session.token });

  return row;
}
