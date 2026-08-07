import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

// Against a real database, so a filter is proved by the rows it returns rather
// than by reading Drizzle's condition tree.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

vi.mock("NextPress/media/config", () => ({
  publicUrl: (key: string) => `https://cdn.test/${key}`,
}));

const { listMediaPaged } = await import("NextPress/db/queries/media");
const { media } = await import("NextPress/db/schema/media");

const AUTHOR = "author-one";
const OTHER = "author-two";

interface Seed {
  filename: string;
  mimeType: string;
  userId?: string;
  status?: "pending" | "ready" | "failed";
  createdAt?: Date;
}

async function seedMedia(rows: Seed[]): Promise<void> {
  await testDb.insert(media).values(
    rows.map((row, index) => ({
      key: `2026/09/${row.filename}`,
      filename: row.filename,
      mimeType: row.mimeType,
      size: 1000 + index,
      userId: row.userId ?? AUTHOR,
      status: row.status ?? ("ready" as const),
      createdAt: row.createdAt ?? new Date(2026, 8, 1 + index),
      variants: {},
    }))
  );
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
  await seedUser(OTHER);
});

afterAll(closeTestDb);

describe("mimeTypes", () => {
  beforeEach(async () => {
    await seedMedia([
      { filename: "a.jpg", mimeType: "image/jpeg" },
      { filename: "b.png", mimeType: "image/png" },
      { filename: "c.pdf", mimeType: "application/pdf" },
      { filename: "d.webp", mimeType: "image/webp" },
    ]);
  });

  test("returns only the requested types", async () => {
    const { rows, total } = await listMediaPaged({
      mimeTypes: ["image/png", "application/pdf"],
    });

    expect(rows.map((row) => row.filename).sort()).toEqual(["b.png", "c.pdf"]);
    expect(total).toBe(2);
  });

  // The media page passes []. An empty IN would match nothing, leaving the
  // library looking empty rather than unfiltered.
  test("an empty list returns everything", async () => {
    const { rows, total } = await listMediaPaged({ mimeTypes: [] });

    expect(rows).toHaveLength(4);
    expect(total).toBe(4);
  });

  test("no list at all returns everything", async () => {
    const { total } = await listMediaPaged({});

    expect(total).toBe(4);
  });

  test("a type nothing matches returns nothing", async () => {
    const { rows, total } = await listMediaPaged({
      mimeTypes: ["image/gif"],
    });

    expect(rows).toHaveLength(0);
    expect(total).toBe(0);
  });
});

describe("status", () => {
  test("an abandoned upload stays out of the library", async () => {
    await seedMedia([
      { filename: "ready.jpg", mimeType: "image/jpeg" },
      { filename: "pending.jpg", mimeType: "image/jpeg", status: "pending" },
      { filename: "failed.jpg", mimeType: "image/jpeg", status: "failed" },
    ]);

    const { rows } = await listMediaPaged({});

    expect(rows.map((row) => row.filename)).toEqual(["ready.jpg"]);
  });
});

describe("authorId", () => {
  test("an upload-only role sees only its own", async () => {
    await seedMedia([
      { filename: "mine.jpg", mimeType: "image/jpeg", userId: AUTHOR },
      { filename: "theirs.jpg", mimeType: "image/jpeg", userId: OTHER },
    ]);

    const { rows, total } = await listMediaPaged({ authorId: AUTHOR });

    expect(rows.map((row) => row.filename)).toEqual(["mine.jpg"]);
    expect(total).toBe(1);
  });
});

describe("search", () => {
  // `_` and `%` are LIKE wildcards someone may legitimately type; unescaped,
  // "a_b" would also match "axb".
  test("an underscore is a literal, not a wildcard", async () => {
    await seedMedia([
      { filename: "a_b.jpg", mimeType: "image/jpeg" },
      { filename: "axb.jpg", mimeType: "image/jpeg" },
    ]);

    const { rows } = await listMediaPaged({ search: "a_b" });

    expect(rows.map((row) => row.filename)).toEqual(["a_b.jpg"]);
  });

  test("a backslash is a literal, not a LIKE escape", async () => {
    await seedMedia([
      { filename: "a\\b.jpg", mimeType: "image/jpeg" },
      { filename: "ab.jpg", mimeType: "image/jpeg" },
    ]);

    const { rows } = await listMediaPaged({ search: "a\\b" });

    expect(rows.map((row) => row.filename)).toEqual(["a\\b.jpg"]);
  });

  test("a percent sign is a literal too", async () => {
    await seedMedia([
      { filename: "50%.jpg", mimeType: "image/jpeg" },
      { filename: "5030.jpg", mimeType: "image/jpeg" },
    ]);

    const { rows } = await listMediaPaged({ search: "50%" });

    expect(rows.map((row) => row.filename)).toEqual(["50%.jpg"]);
  });

  test("matching is case-insensitive and partial", async () => {
    await seedMedia([{ filename: "Holiday.JPG", mimeType: "image/jpeg" }]);

    const { rows } = await listMediaPaged({ search: "holid" });

    expect(rows).toHaveLength(1);
  });

  test("a search under three characters after trimming is ignored", async () => {
    await seedMedia([
      { filename: "ab.jpg", mimeType: "image/jpeg" },
      { filename: "cd.jpg", mimeType: "image/jpeg" },
    ]);

    const { rows } = await listMediaPaged({ search: " ab " });

    expect(rows).toHaveLength(2);
  });
});

describe("paging", () => {
  beforeEach(async () => {
    await seedMedia(
      Array.from({ length: 25 }, (_, index) => ({
        filename: `f${String(index).padStart(2, "0")}.jpg`,
        mimeType: "image/jpeg",
        createdAt: new Date(2026, 8, 1, 0, index),
      }))
    );
  });

  test("a page holds perPage rows and total counts them all", async () => {
    const { rows, total } = await listMediaPaged({ page: 1, perPage: 20 });

    expect(rows).toHaveLength(20);
    expect(total).toBe(25);
  });

  test("the last page holds the remainder", async () => {
    const { rows } = await listMediaPaged({ page: 2, perPage: 20 });

    expect(rows).toHaveLength(5);
  });

  // The grid renders newest first, which is what makes a fresh upload appear
  // at the top rather than on the last page.
  test("newest first by default", async () => {
    const { rows } = await listMediaPaged({ perPage: 3 });

    expect(rows.map((row) => row.filename)).toEqual([
      "f24.jpg",
      "f23.jpg",
      "f22.jpg",
    ]);
  });
});

describe("the list row", () => {
  test("a thumb variant becomes the thumbnail url", async () => {
    await testDb.insert(media).values({
      key: "2026/09/abc/original.jpg",
      filename: "withthumb.jpg",
      mimeType: "image/jpeg",
      size: 5000,
      width: 800,
      height: 600,
      userId: AUTHOR,
      status: "ready",
      variants: {
        thumb: {
          key: "2026/09/abc/thumb.webp",
          mimeType: "image/webp",
          size: 320,
        },
      },
    });

    const { rows } = await listMediaPaged({});

    expect(rows[0]).toMatchObject({
      url: "https://cdn.test/2026/09/abc/original.jpg",
      thumbUrl: "https://cdn.test/2026/09/abc/thumb.webp",
      width: 800,
      height: 600,
    });
  });

  // A row whose worker produced no derivatives still has to render.
  test("a row with no thumb falls back to the full object", async () => {
    await seedMedia([{ filename: "bare.jpg", mimeType: "image/jpeg" }]);

    const { rows } = await listMediaPaged({});

    expect(rows[0].thumbUrl).toBe("https://cdn.test/2026/09/bare.jpg");
  });
});
