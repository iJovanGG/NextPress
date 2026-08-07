import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

// The bulk delete against real rows. The guard is stubbed per id -- the
// authorization logic has its own unit tests -- but the rows it removes and the
// objects it asks storage for are the real thing.
const guards = vi.hoisted(() => ({
  canCurrentUserListMedia: vi.fn(),
  canCurrentUserManageMedia: vi.fn(),
  canCurrentUserUploadMedia: vi.fn(),
}));

const storage = vi.hoisted(() => ({
  deleteObject: vi.fn(),
  presignUpload: vi.fn(),
  UPLOAD_ID_METADATA: "uploadid",
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("NextPress/guards/mediaGuards", () => guards);
vi.mock("NextPress/media/storage", () => storage);
vi.mock("NextPress/media/config", () => ({
  publicUrl: (key: string) => `https://cdn.test/${key}`,
}));
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { deleteManyMedia } = await import("../../app/cpanel/(panel)/media/actions");
const { findMediaById } = await import("NextPress/db/queries/media");
const { media } = await import("NextPress/db/schema/media");

const AUTHOR = "delete-author";
const OTHER = "delete-other";

async function seedRow(
  filename: string,
  userId = AUTHOR,
  variants: Record<string, { key: string; mimeType: string; size: number }> = {}
): Promise<number> {
  const [row] = await testDb
    .insert(media)
    .values({
      key: `2026/09/${filename}/original.jpg`,
      filename,
      mimeType: "image/jpeg",
      size: 1000,
      userId,
      status: "ready",
      variants,
    })
    .returning({ id: media.id });

  return row.id;
}

beforeEach(async () => {
  vi.clearAllMocks();
  guards.canCurrentUserManageMedia.mockResolvedValue(true);
  storage.deleteObject.mockResolvedValue(undefined);

  await truncateAll();
  await seedUser(AUTHOR);
  await seedUser(OTHER);
});

afterAll(closeTestDb);

test("every selected row is gone afterwards", async () => {
  const ids = [
    await seedRow("a.jpg"),
    await seedRow("b.jpg"),
    await seedRow("c.jpg"),
  ];

  await deleteManyMedia(ids);

  for (const id of ids) {
    expect(await findMediaById(id)).toBeUndefined();
  }
});

test("rows outside the selection survive", async () => {
  const doomed = await seedRow("doomed.jpg");
  const kept = await seedRow("kept.jpg");

  await deleteManyMedia([doomed]);

  expect(await findMediaById(kept)).toBeDefined();
});

// Deleting the row alone would orphan the derivatives, leaving bytes in the
// bucket nothing points at.
test("the canonical object and every variant are deleted", async () => {
  const id = await seedRow("withvariants.jpg", AUTHOR, {
    thumb: { key: "v/thumb.webp", mimeType: "image/webp", size: 10 },
    large: { key: "v/large.webp", mimeType: "image/webp", size: 20 },
  });

  await deleteManyMedia([id]);

  const keys = storage.deleteObject.mock.calls.map((call) => call[0]);
  expect(keys.sort()).toEqual([
    "2026/09/withvariants.jpg/original.jpg",
    "v/large.webp",
    "v/thumb.webp",
  ]);
});

// Each id is checked on its own: a selection spanning someone else's upload
// deletes what it may and leaves the rest.
test("an unauthorised row survives while the rest are deleted", async () => {
  const mine = await seedRow("mine.jpg", AUTHOR);
  const theirs = await seedRow("theirs.jpg", OTHER);

  guards.canCurrentUserManageMedia.mockImplementation(
    async (row?: { userId?: string | null }) =>
      row?.userId === AUTHOR
  );

  await deleteManyMedia([mine, theirs]);

  expect(await findMediaById(mine)).toBeUndefined();
  expect(await findMediaById(theirs)).toBeDefined();
});

test("a selection of only unauthorised rows deletes nothing", async () => {
  const theirs = await seedRow("theirs.jpg", OTHER);
  guards.canCurrentUserManageMedia.mockResolvedValue(false);

  await deleteManyMedia([theirs]);

  expect(await findMediaById(theirs)).toBeDefined();
  expect(storage.deleteObject).not.toHaveBeenCalled();
});

test("an id that no longer exists is skipped", async () => {
  const real = await seedRow("real.jpg");

  await deleteManyMedia([real, 999_999]);

  expect(await findMediaById(real)).toBeUndefined();
});

test("a repeated id deletes once", async () => {
  const id = await seedRow("once.jpg");

  await deleteManyMedia([id, id, id]);

  expect(storage.deleteObject).toHaveBeenCalledTimes(1);
});

test("an empty selection touches nothing", async () => {
  const kept = await seedRow("kept.jpg");

  await deleteManyMedia([]);

  expect(await findMediaById(kept)).toBeDefined();
  expect(storage.deleteObject).not.toHaveBeenCalled();
});
