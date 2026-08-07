import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

// The conditional UPDATE is the whole idempotency story. Against a real row it
// can be proved by what the row holds afterwards, rather than by reading the
// WHERE clause Drizzle built.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

vi.mock("NextPress/media/config", () => ({
  publicUrl: (key: string) => `https://cdn.test/${key}`,
}));

const { completeMediaUpload, failMediaUpload, findMediaById } = await import(
  "NextPress/db/queries/media"
);
const { media } = await import("NextPress/db/schema/media");

const AUTHOR = "upload-author";

const VERIFIED = {
  key: "2026/09/pending/original.jpg",
  mimeType: "image/webp",
  size: 4321,
  width: 800,
  height: 600,
  variants: {
    thumb: { key: "k/thumb.webp", mimeType: "image/webp", size: 320 },
  },
};

async function pendingRow(): Promise<number> {
  const [row] = await testDb
    .insert(media)
    .values({
      key: "2026/09/pending/original.jpg",
      filename: "pending.jpg",
      mimeType: "image/jpeg",
      size: 9999,
      userId: AUTHOR,
      status: "pending",
      variants: {},
    })
    .returning({ id: media.id });

  return row.id;
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("a pending row is completed with what the verifier found", async () => {
  const id = await pendingRow();

  await expect(completeMediaUpload(id, VERIFIED)).resolves.toBe(true);

  const row = await findMediaById(id);
  expect(row).toMatchObject({
    status: "ready",
    mimeType: "image/webp",
    size: 4321,
    width: 800,
    height: 600,
  });
  expect(row?.variants.thumb.key).toBe("k/thumb.webp");
});

// Queues are at-least-once, so the same result arrives twice. The second must
// change nothing and must not read as an error.
test("a redelivery changes nothing and reports no write", async () => {
  const id = await pendingRow();

  await completeMediaUpload(id, VERIFIED);
  const first = await findMediaById(id);

  await expect(
    completeMediaUpload(id, { ...VERIFIED, size: 1, mimeType: "image/png" })
  ).resolves.toBe(false);

  const second = await findMediaById(id);
  expect(second).toEqual(first);
});

// A failure racing a success must not strip a ready row's bytes.
test("a late failure cannot unsettle a ready row", async () => {
  const id = await pendingRow();
  await completeMediaUpload(id, VERIFIED);

  await expect(failMediaUpload(id)).resolves.toBe(false);

  expect((await findMediaById(id))?.status).toBe("ready");
});

test("a pending row can be failed", async () => {
  const id = await pendingRow();

  await expect(failMediaUpload(id)).resolves.toBe(true);

  expect((await findMediaById(id))?.status).toBe("failed");
});

// Whatever the verifier could not measure must be cleared, not left holding
// what the client claimed.
test("dimensions it was not given are cleared", async () => {
  const id = await pendingRow();

  await completeMediaUpload(id, {
    ...VERIFIED,
    width: undefined,
    height: undefined,
  });

  const row = await findMediaById(id);
  expect(row?.width).toBeNull();
  expect(row?.height).toBeNull();
});

test("the filename is left alone when none was supplied", async () => {
  const id = await pendingRow();

  await completeMediaUpload(id, VERIFIED);

  expect((await findMediaById(id))?.filename).toBe("pending.jpg");
});

test("a supplied filename replaces it", async () => {
  const id = await pendingRow();

  await completeMediaUpload(id, { ...VERIFIED, filename: "renamed.webp" });

  expect((await findMediaById(id))?.filename).toBe("renamed.webp");
});

// A verifier can store the upload under another name, such as a converted copy.
test("the key the verifier reports replaces the signed one", async () => {
  const id = await pendingRow();

  await completeMediaUpload(id, { ...VERIFIED, key: "2026/09/pending/full.webp" });

  expect((await findMediaById(id))?.key).toBe("2026/09/pending/full.webp");
});

test("the same key as before still completes", async () => {
  const id = await pendingRow();

  await expect(completeMediaUpload(id, VERIFIED)).resolves.toBe(true);

  expect((await findMediaById(id))?.key).toBe("2026/09/pending/original.jpg");
});

test("a second completion cannot change the key", async () => {
  const id = await pendingRow();
  await completeMediaUpload(id, { ...VERIFIED, key: "2026/09/pending/full.webp" });

  await expect(completeMediaUpload(id, { ...VERIFIED, key: "2026/09/pending/other.webp" })).resolves.toBe(false);

  expect((await findMediaById(id))?.key).toBe("2026/09/pending/full.webp");
});
