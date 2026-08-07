import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";

// The user and its credential account are written in one transaction. Note the
// rollback itself is unreachable from a test: the account insert generates its
// own uuid and its only constraint is the user FK the same transaction just
// satisfied, so nothing a caller passes can make the second statement fail.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { insertUserWithPassword, findCredentialAccount, findUserById } =
  await import("NextPress/db/queries/users");
const { account, user } = await import("NextPress/db/schema/auth");

function input(overrides: Partial<Parameters<typeof insertUserWithPassword>[0]> = {}) {
  return {
    name: "Ada",
    email: "ada@test.local",
    passwordHash: "hashed",
    roleName: "admin",
    ...overrides,
  };
}

beforeEach(truncateAll);
afterAll(closeTestDb);

test("a user and its credential account are written together", async () => {
  const id = await insertUserWithPassword(input());

  expect(await findUserById(id)).toMatchObject({
    name: "Ada",
    email: "ada@test.local",
    roleName: "admin",
  });
  expect(await findCredentialAccount(id)).toMatchObject({ password: "hashed" });
});

test("the account is the credential provider, since that is what a password login looks for", async () => {
  const id = await insertUserWithPassword(input());

  const [row] = await testDb.select().from(account);
  expect(row.providerId).toBe("credential");
  expect(row.userId).toBe(id);
});

test("accountId mirrors the user id rather than being a second identifier", async () => {
  const id = await insertUserWithPassword(input());

  const [row] = await testDb.select().from(account);
  expect(row.accountId).toBe(id);
});

test("a duplicate email leaves no account row behind -- the unique violation stops the pair", async () => {
  await insertUserWithPassword(input());

  await expect(insertUserWithPassword(input({ name: "Grace" }))).rejects.toThrow();

  expect(await testDb.select().from(user)).toHaveLength(1);
  expect(await testDb.select().from(account)).toHaveLength(1);
});

test("the email is verified on creation, since an admin made the account rather than the holder", async () => {
  const id = await insertUserWithPassword(input());

  const [row] = await testDb.select().from(user);
  expect(row.emailVerified).toBe(true);
  expect(row.id).toBe(id);
});
