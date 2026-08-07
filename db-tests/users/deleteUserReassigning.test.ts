import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

// This function exists because pages.author_id and media.user_id both restrict,
// so the reassignment has to happen before the delete. Note the transaction's
// rollback is unreachable from a test: once both updates land, nothing
// referencing the user restricts any more, so the delete cannot fail.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

vi.mock("NextPress/media/config", () => ({
  publicUrl: (key: string) => `https://cdn.test/${key}`,
}));

const { deleteUserReassigning, findUserById } = await import(
  "NextPress/db/queries/users"
);
const { account, session, user } = await import("NextPress/db/schema/auth");
const { media } = await import("NextPress/db/schema/media");
const { pages } = await import("NextPress/db/schema/pages");

const LEAVING = "leaving";
const INHERITOR = "inheritor";
const BYSTANDER = "bystander";

async function seedPage(slug: string, authorId: string): Promise<void> {
  await testDb.insert(pages).values({ slug, title: slug, authorId });
}

async function seedMedia(key: string, userId: string): Promise<number> {
  const [row] = await testDb
    .insert(media)
    .values({ key, filename: key, mimeType: "image/jpeg", size: 1, userId })
    .returning({ id: media.id });

  return row.id;
}

async function seedSession(userId: string): Promise<void> {
  await testDb.insert(session).values({
    id: `session-${userId}`,
    token: `token-${userId}`,
    userId,
    // No defaultNow on session.updatedAt -- only $onUpdate, so an insert must
    // supply it.
    updatedAt: new Date(),
    expiresAt: new Date(Date.now() + 60_000),
  });
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(LEAVING);
  await seedUser(INHERITOR);
  await seedUser(BYSTANDER);
});

afterAll(closeTestDb);

test("pages and media move to the inheritor before the user is deleted -- both foreign keys restrict", async () => {
  await seedPage("post", LEAVING);
  await seedMedia("photo.jpg", LEAVING);

  await deleteUserReassigning(LEAVING, INHERITOR, testDb);

  expect(await findUserById(LEAVING)).toBeUndefined();
  expect((await testDb.select().from(pages))[0].authorId).toBe(INHERITOR);
  expect((await testDb.select().from(media))[0].userId).toBe(INHERITOR);
});

// Establishes why the function exists at all: the bare delete cannot work.
test("deleting an author outright is refused by the database", async () => {
  await seedPage("post", LEAVING);

  await expect(
    testDb.delete(user).where(eq(user.id, LEAVING))
  ).rejects.toThrow();

  expect(await findUserById(LEAVING)).toBeDefined();
});

test("the user's sessions and accounts go with them, since those cascade", async () => {
  await seedSession(LEAVING);
  await testDb.insert(account).values({
    id: "acct",
    accountId: LEAVING,
    providerId: "credential",
    userId: LEAVING,
    updatedAt: new Date(),
  });

  await deleteUserReassigning(LEAVING, INHERITOR, testDb);

  expect(await testDb.select().from(session)).toEqual([]);
  expect(await testDb.select().from(account)).toEqual([]);
});

test("another author's pages are untouched", async () => {
  await seedPage("mine", LEAVING);
  await seedPage("theirs", BYSTANDER);

  await deleteUserReassigning(LEAVING, INHERITOR, testDb);

  const rows = await testDb.select().from(pages);
  expect(rows.find((row) => row.slug === "theirs")?.authorId).toBe(BYSTANDER);
  expect(rows.find((row) => row.slug === "mine")?.authorId).toBe(INHERITOR);
});

test("a profile image the deleted user owned survives -- media reassigns rather than cascading", async () => {
  const mediaId = await seedMedia("avatar.jpg", LEAVING);
  await testDb
    .update(user)
    .set({ profileImageId: mediaId })
    .where(eq(user.id, LEAVING));

  await deleteUserReassigning(LEAVING, INHERITOR, testDb);

  const [row] = await testDb.select().from(media);
  expect(row.id).toBe(mediaId);
  expect(row.userId).toBe(INHERITOR);
});

test("an inheritor who does not exist is refused, leaving the author and the user alone", async () => {
  await seedPage("post", LEAVING);

  await expect(
    deleteUserReassigning(LEAVING, "never-existed", testDb)
  ).rejects.toThrow();

  expect((await testDb.select().from(pages))[0].authorId).toBe(LEAVING);
  expect(await findUserById(LEAVING)).toBeDefined();
});
