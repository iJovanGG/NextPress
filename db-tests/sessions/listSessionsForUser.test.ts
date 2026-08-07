import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

// Session rows are inserted directly: every function here takes a userId or a
// token as an argument, so none of them reads a cookie or a request. Note
// session.updatedAt has no defaultNow, only $onUpdate, so an insert must supply
// it.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const {
  listSessionsForUser,
  deleteSessionForUser,
  deleteSessionsForUser,
  findSessionIdByToken,
} = await import("NextPress/db/queries/sessions");
const { session } = await import("NextPress/db/schema/auth");

const OWNER = "owner";
const OTHER = "other";

interface Seed {
  id: string;
  userId?: string;
  expiresAt?: Date;
  createdAt?: Date;
}

async function seedSessions(rows: Seed[]): Promise<void> {
  await testDb.insert(session).values(
    rows.map((row, index) => ({
      id: row.id,
      token: `token-${row.id}`,
      userId: row.userId ?? OWNER,
      expiresAt: row.expiresAt ?? new Date(Date.now() + 60_000),
      createdAt: row.createdAt ?? new Date(2026, 0, 1 + index),
      updatedAt: new Date(),
    }))
  );
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(OWNER);
  await seedUser(OTHER);
});

afterAll(closeTestDb);

test("an expired row is not somewhere the account is signed in, so it is not listed", async () => {
  await seedSessions([
    { id: "live" },
    { id: "lapsed", expiresAt: new Date(Date.now() - 60_000) },
  ]);

  const rows = await listSessionsForUser(OWNER);
  expect(rows.map((row) => row.id)).toEqual(["live"]);
});

test("no token reaches the session list, since a live token in the HTML is the session", async () => {
  await seedSessions([{ id: "live" }]);

  const [row] = await listSessionsForUser(OWNER);
  expect(row).not.toHaveProperty("token");
});

test("sessions are newest first", async () => {
  await seedSessions([
    { id: "older", createdAt: new Date(2026, 0, 1) },
    { id: "newer", createdAt: new Date(2026, 0, 9) },
  ]);

  const rows = await listSessionsForUser(OWNER);
  expect(rows.map((row) => row.id)).toEqual(["newer", "older"]);
});

test("another user's sessions are not listed", async () => {
  await seedSessions([{ id: "mine" }, { id: "theirs", userId: OTHER }]);

  expect((await listSessionsForUser(OWNER)).map((row) => row.id)).toEqual([
    "mine",
  ]);
});

test("deleteSessionForUser refuses another user's id in the same statement, leaving the row", async () => {
  await seedSessions([{ id: "theirs", userId: OTHER }]);

  expect(await deleteSessionForUser("theirs", OWNER)).toBeUndefined();
  expect(await listSessionsForUser(OTHER)).toHaveLength(1);
});

test("deleting returns the token, so the caller can drop the cache entry", async () => {
  await seedSessions([{ id: "mine" }]);

  expect(await deleteSessionForUser("mine", OWNER)).toMatchObject({
    token: "token-mine",
  });
  expect(await listSessionsForUser(OWNER)).toEqual([]);
});

test("findSessionIdByToken finds by the bare token", async () => {
  await seedSessions([{ id: "mine" }]);

  expect(await findSessionIdByToken("token-mine")).toBe("mine");
  expect(await findSessionIdByToken("token-mine.signature")).toBeUndefined();
});

async function storedTokens(userId: string): Promise<string[]> {
  const stored = await testDb.select({ token: session.token }).from(session).where(eq(session.userId, userId));
  return stored.map((entry) => entry.token);
}

// A lapsed session still has a cache entry to drop, so its token is returned too.
test("deleteSessionsForUser clears every session including expired ones, returns their tokens, and touches nobody else's", async () => {
  await seedSessions([
    { id: "live" },
    { id: "lapsed", expiresAt: new Date(Date.now() - 60_000) },
    { id: "theirs", userId: OTHER },
  ]);

  const deleted = await deleteSessionsForUser(OWNER);

  expect(deleted.sort()).toEqual(["token-lapsed", "token-live"]);
  expect(await storedTokens(OWNER)).toEqual([]);
  expect(await storedTokens(OTHER)).toEqual(["token-theirs"]);
});
