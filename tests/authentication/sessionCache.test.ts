import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";

// The module under test reaches for request headers, better-auth and the
// database. Each is replaced so the cache itself is what is exercised.
const getSessionMock = vi.fn();
const isActiveRoleMock = vi.fn();
const deleteSessionsMock = vi.fn();
const recordMock = vi.fn();
let cookieToken: string | null = "tok-a";

// Stands in for the HMAC, so a key is predictable without a secret.
const signature = (token: string) => `sig(${token})`;

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("better-auth/cookies", () => ({ getSessionCookie: () => cookieToken }));
vi.mock("NextPress/authentication/auth", () => ({
  auth: { api: { getSession: (...args: unknown[]) => getSessionMock(...args) } },
}));
vi.mock("better-auth/crypto", () => ({
  makeSignature: async (value: string) => signature(value),
}));
vi.mock("NextPress/authentication/config", () => ({
  authConfig: () => ({ secret: "s", baseUrl: "http://localhost" }),
}));
vi.mock("NextPress/authentication/sessionNotify", () => ({
  recordSessionInvalidation: (...args: unknown[]) => recordMock(...args),
}));
vi.mock("NextPress/db/queries/sessions", () => ({
  deleteSessionsForUser: (...args: unknown[]) => deleteSessionsMock(...args),
}));

const {
  getCachedSession,
  invalidateCookie,
  invalidateSessionByToken,
  invalidateUserSessions,
  clearSessionCache,
  ttlFor,
} = await import("NextPress/authentication/sessionCache");

vi.spyOn(nextpressRegistries.roles, "isActive").mockImplementation((role) =>
  isActiveRoleMock(role)
);

function sessionFor(userId: string, expiresInMs = 60_000) {
  return {
    session: { id: "s1", userId, token: "tok-a", expiresAt: new Date(Date.now() + expiresInMs) },
    user: { id: userId, name: "A", email: "a@example.com", roleName: "admin" },
  };
}

beforeEach(() => {
  clearSessionCache();
  cookieToken = "tok-a";
  getSessionMock.mockReset();
  isActiveRoleMock.mockReset();
  deleteSessionsMock.mockReset();
  recordMock.mockReset();
  getSessionMock.mockResolvedValue(sessionFor("u1"));
  isActiveRoleMock.mockReturnValue(true);
  deleteSessionsMock.mockResolvedValue([]);
});

afterEach(() => vi.useRealTimers());

describe("getCachedSession", () => {
  test("holds the identity, and nothing more", async () => {
    const entry = await getCachedSession();

    expect(entry).toEqual({ userId: "u1", userRole: "admin" });
  });

  test("refuses a session whose role is no longer declared", async () => {
    isActiveRoleMock.mockReturnValue(false);

    expect(await getCachedSession()).toBeUndefined();
  });

  test("a second read serves from cache without touching better-auth", async () => {
    await getCachedSession();
    await getCachedSession();

    expect(getSessionMock).toHaveBeenCalledTimes(1);
  });

  test("undefined when no cookie, and nothing is resolved", async () => {
    cookieToken = null;

    expect(await getCachedSession()).toBeUndefined();
    expect(getSessionMock).not.toHaveBeenCalled();
  });

  test("undefined when the cookie names a session the database lost", async () => {
    getSessionMock.mockResolvedValue(null);

    expect(await getCachedSession()).toBeUndefined();
  });

  test("an absent session is not cached, so the next read asks again", async () => {
    getSessionMock.mockResolvedValue(null);
    await getCachedSession();
    await getCachedSession();

    expect(getSessionMock).toHaveBeenCalledTimes(2);
  });

  test("concurrent callers share one resolve", async () => {
    const [first, second] = await Promise.all([getCachedSession(), getCachedSession()]);

    expect(getSessionMock).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
  });

  test("two tokens never read each other's entry", async () => {
    getSessionMock.mockResolvedValue(sessionFor("u1"));
    const first = await getCachedSession();

    cookieToken = "tok-b";
    getSessionMock.mockResolvedValue(sessionFor("u2"));
    const second = await getCachedSession();

    expect(first?.userId).toBe("u1");
    expect(second?.userId).toBe("u2");
  });
});

describe("failure", () => {
  // An outage must not be
  // indistinguishable from a user who holds nothing.
  test("a database failure propagates rather than reading as no capabilities", async () => {
    getSessionMock.mockRejectedValue(new Error("connection refused"));

    await expect(getCachedSession()).rejects.toThrow("connection refused");
  });

  test("a rejected resolve caches nothing", async () => {
    getSessionMock.mockRejectedValueOnce(new Error("connection refused"));
    await expect(getCachedSession()).rejects.toThrow();

    expect((await getCachedSession())?.userId).toBe("u1");
  });
});

// The TTL decision only, not lru-cache's expiry: the cache reads a clock no
// fake timer can reach, and its own suite covers the countdown.
describe("ttlFor", () => {
  const now = Date.parse("2026-09-16T12:00:00Z");

  test("leaves the default TTL when the session outlives it", () => {
    // A week out, as a fresh better-auth session is.
    expect(ttlFor(new Date(now + 7 * 24 * 60 * 60_000), now)).toBeUndefined();
  });

  test("caps the entry when the session expires sooner", () => {
    // The minute the cache would otherwise hold it for outlives the session.
    expect(ttlFor(new Date(now + 30_000), now)).toBe(30_000);
  });

  test("an already expired session floors at 1, never 0", () => {
    // lru-cache reads a ttl of 0 as "never expires", which would pin a dead
    // session in the cache permanently.
    expect(ttlFor(new Date(now - 10_000), now)).toBe(1);
  });

  test("the TTL boundary itself is not capped", () => {
    expect(ttlFor(new Date(now + 60_000), now)).toBeUndefined();
  });
});

describe("invalidation", () => {
  test("invalidateCookie forces the next read to resolve again", async () => {
    await getCachedSession();
    invalidateCookie("tok-a");
    await getCachedSession();

    expect(getSessionMock).toHaveBeenCalledTimes(2);
  });

  // The bug this replaced: entries are keyed by the signed cookie, so deleting
  // by the bare token the database holds used to match nothing at all.
  test("invalidateSessionByToken reaches the entry the cookie keyed", async () => {
    cookieToken = `bare.${signature("bare")}`;
    await getCachedSession();

    await invalidateSessionByToken("bare");
    await getCachedSession();

    expect(getSessionMock).toHaveBeenCalledTimes(2);
  });

  test("invalidateUserSessions drops every one of the user's entries", async () => {
    cookieToken = `t1.${signature("t1")}`;
    await getCachedSession();
    cookieToken = `t2.${signature("t2")}`;
    await getCachedSession();
    expect(getSessionMock).toHaveBeenCalledTimes(2);

    deleteSessionsMock.mockResolvedValue(["t1", "t2"]);
    await invalidateUserSessions("u1");

    expect(deleteSessionsMock).toHaveBeenCalledWith("u1");

    cookieToken = `t1.${signature("t1")}`;
    await getCachedSession();
    cookieToken = `t2.${signature("t2")}`;
    await getCachedSession();
    expect(getSessionMock).toHaveBeenCalledTimes(4);
  });

  // The outbox must hold only dead cookies, so the event follows the delete.
  test("invalidateUserSessions tells the other instances after the rows are deleted", async () => {
    deleteSessionsMock.mockResolvedValue(["t1", "t2"]);

    await invalidateUserSessions("u1");

    expect(recordMock).toHaveBeenCalledWith([`t1.${signature("t1")}`, `t2.${signature("t2")}`]);
    expect(deleteSessionsMock.mock.invocationCallOrder[0]).toBeLessThan(recordMock.mock.invocationCallOrder[0]);
  });

  test("clearSessionCache clears every token", async () => {
    await getCachedSession();
    cookieToken = "tok-b";
    await getCachedSession();

    clearSessionCache();

    cookieToken = "tok-a";
    await getCachedSession();
    expect(getSessionMock).toHaveBeenCalledTimes(3);
  });
});

// The property lru-cache was chosen for: unbounded growth was the original
// concern, so the ceiling is asserted rather than assumed.
describe("the max ceiling", () => {
  test("evicts rather than growing without bound", async () => {
    const cache = globalThis.__NEXTPRESS_CACHES__!.sessions!;
    const max = cache.max;

    for (let i = 0; i < max + 100; i++) {
      cookieToken = `tok-${i}`;
      await getCachedSession();
    }

    expect(cache.size).toBe(max);
    // The first token inserted is long gone.
    expect(cache.has("tok-0")).toBe(false);
    expect(cache.has(`tok-${max + 99}`)).toBe(true);
  });
});
