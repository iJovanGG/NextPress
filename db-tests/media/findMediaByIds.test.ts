import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

// Against a real database, so the batch read is proved by the rows it returns
// rather than by reading Drizzle's condition tree. The guard is stubbed per
// test -- the authorization logic has its own unit tests -- but the rows it
// reads are the real thing, same pattern as deleteManyMedia.test.ts.
const guards = vi.hoisted(() => ({
  canCurrentUserListMedia: vi.fn(),
  isMediaListed: (access: { visibility: { authorId?: string } }, subject: { userId: string | null }) =>
    access.visibility.authorId === undefined || subject.userId === access.visibility.authorId,
}));

vi.mock("NextPress/guards/mediaGuards", () => guards);

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

vi.mock("NextPress/media/config", () => ({
  publicUrl: (key: string) => `https://cdn.test/${key}`,
}));

const { findMediaByIds } = await import("NextPress/db/queries/media");
const { pickManyMedia } = await import("NextPress/media/actions");
const { media } = await import("NextPress/db/schema/media");

const AUTHOR = "author-one";
const OTHER = "author-two";

interface Seed {
  filename: string;
  userId?: string;
  status?: "pending" | "ready" | "failed";
}

// Returns the ids Postgres assigned, in insertion order, since both
// findMediaByIds and pickManyMedia take raw ids rather than filenames.
async function seedMedia(rows: Seed[]): Promise<number[]> {
  const inserted = await testDb
    .insert(media)
    .values(
      rows.map((row) => ({
        key: `2026/09/${row.filename}`,
        filename: row.filename,
        mimeType: "image/jpeg",
        size: 1000,
        userId: row.userId ?? AUTHOR,
        status: row.status ?? ("ready" as const),
        variants: {},
      }))
    )
    .returning({ id: media.id });

  return inserted.map((row) => row.id);
}

beforeEach(async () => {
  guards.canCurrentUserListMedia.mockResolvedValue({ visibility: {} });

  await truncateAll();
  await seedUser(AUTHOR);
  await seedUser(OTHER);
});

afterEach(() => vi.restoreAllMocks());

afterAll(closeTestDb);

test("findMediaByIds reads every requested row with one query", async () => {
  const querySpy = vi.spyOn(testDb, "select");
  const [a, b] = await seedMedia([{ filename: "a.jpg" }, { filename: "b.jpg" }]);

  const rows = await findMediaByIds([a, b]);

  expect(rows.map((row) => row.filename).sort()).toEqual(["a.jpg", "b.jpg"]);
  expect(querySpy).toHaveBeenCalledTimes(1);
});

test("findMediaByIds keeps the requested order, not insertion order", async () => {
  const [a, b] = await seedMedia([{ filename: "a.jpg" }, { filename: "b.jpg" }]);

  const rows = await findMediaByIds([b, a]);

  expect(rows.map((row) => row.filename)).toEqual(["b.jpg", "a.jpg"]);
});

test("findMediaByIds leaves out an id with no row", async () => {
  const [a] = await seedMedia([{ filename: "a.jpg" }]);

  const rows = await findMediaByIds([a, a + 999]);

  expect(rows.map((row) => row.filename)).toEqual(["a.jpg"]);
});

test("findMediaByIds leaves out a pending or failed row", async () => {
  const [ready, pending, failed] = await seedMedia([
    { filename: "ready.jpg", status: "ready" },
    { filename: "pending.jpg", status: "pending" },
    { filename: "failed.jpg", status: "failed" },
  ]);

  const rows = await findMediaByIds([ready, pending, failed]);

  expect(rows.map((row) => row.filename)).toEqual(["ready.jpg"]);
});

test("findMediaByIds with an empty list returns nothing and runs no query", async () => {
  const querySpy = vi.spyOn(testDb, "select");

  const rows = await findMediaByIds([]);

  expect(rows).toEqual([]);
  expect(querySpy).not.toHaveBeenCalled();
});

test("pickManyMedia keeps the requested order across the picked values", async () => {
  const [a, b] = await seedMedia([{ filename: "a.jpg" }, { filename: "b.jpg" }]);

  const picked = await pickManyMedia([b, a]);

  expect(picked.map((item) => item.filename)).toEqual(["b.jpg", "a.jpg"]);
});

test("pickManyMedia applies the list access rule per row", async () => {
  guards.canCurrentUserListMedia.mockResolvedValue({ visibility: { authorId: AUTHOR } });
  const [mine, theirs] = await seedMedia([
    { filename: "mine.jpg", userId: AUTHOR },
    { filename: "theirs.jpg", userId: OTHER },
  ]);

  const picked = await pickManyMedia([mine, theirs]);

  expect(picked.map((item) => item.filename)).toEqual(["mine.jpg"]);
});

test("pickManyMedia returns nothing when the caller cannot list media", async () => {
  guards.canCurrentUserListMedia.mockResolvedValue(undefined);
  const [a] = await seedMedia([{ filename: "a.jpg" }]);

  expect(await pickManyMedia([a])).toEqual([]);
});
