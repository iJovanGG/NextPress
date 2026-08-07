import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, seedUser, testDb, truncateAll } from "../client";

// The suffix search is a LIKE against real rows, and the unique index is what
// actually protects the slug -- neither is provable against a mock.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { uniqueSlug, createPage } = await import("NextPress/db/queries/pages");
const { SlugSuffixExhaustedError } = await import("NextPress/db/queries/slug");
const { pages, SLUG_INPUT_MAX_LENGTH, SLUG_MAX_LENGTH } = await import(
  "NextPress/db/schema/pages"
);

const AUTHOR = "author";
const TYPE = "page";

async function seedSlugs(slugs: string[], pageType = TYPE): Promise<void> {
  await testDb.insert(pages).values(
    slugs.map((slug) => ({ slug, title: slug, authorId: AUTHOR, pageType }))
  );
}

beforeEach(async () => {
  await truncateAll();
  await seedUser(AUTHOR);
});

afterAll(closeTestDb);

test("a free slug is returned unchanged", async () => {
  expect(await uniqueSlug("about", TYPE)).toBe("about");
});

test("a taken slug gets the lowest free suffix, not the next one after the highest", async () => {
  await seedSlugs(["a", "a-2", "a-4"]);

  expect(await uniqueSlug("a", TYPE)).toBe("a-3");
});

test("the same slug is free in a different page type -- the unique index is on the pair", async () => {
  await seedSlugs(["about"], "post");

  expect(await uniqueSlug("about", TYPE)).toBe("about");
});

test("a trashed page frees its slug, and the unique index allows the second one", async () => {
  await testDb.insert(pages).values({ slug: "about", title: "About", authorId: AUTHOR, pageType: TYPE, status: "trash" });

  expect(await uniqueSlug("about", TYPE)).toBe("about");
  await seedSlugs(["about"]);
});

test("the page being renamed does not collide with itself", async () => {
  const [row] = await testDb
    .insert(pages)
    .values({ slug: "about", title: "About", authorId: AUTHOR, pageType: TYPE })
    .returning({ id: pages.id });

  expect(await uniqueSlug("about", TYPE, row.id)).toBe("about");
});

test("an underscore in the slug is a literal, not a wildcard", async () => {
  await seedSlugs(["a_b", "axb-2"]);

  expect(await uniqueSlug("a_b", TYPE)).toBe("a_b-2");
});

// The base is no longer trimmed to make room, so a suffixed slug still starts
// with its base and the `like base-%` lookup keeps finding it.
test("a slug at the input limit still suffixes distinctly", async () => {
  const base = "a".repeat(SLUG_INPUT_MAX_LENGTH);
  await seedSlugs([base]);

  const second = await uniqueSlug(base, TYPE);
  expect(second).toBe(`${base}-2`);

  await seedSlugs([second]);
  expect(await uniqueSlug(base, TYPE)).toBe(`${base}-3`);
});

test("the last copy a maximum-length slug can take still fits the column", async () => {
  const base = "a".repeat(SLUG_INPUT_MAX_LENGTH);
  await seedSlugs([
    base,
    ...Array.from({ length: 97 }, (_, i) => `${base}-${i + 2}`),
  ]);

  const last = await uniqueSlug(base, TYPE);
  expect(last).toBe(`${base}-99`);
  expect(last.length).toBe(SLUG_MAX_LENGTH);

  await expect(
    createPage({ slug: last, content: [], authorId: AUTHOR, pageType: TYPE })
  ).resolves.toMatchObject({ slug: last });
});

// Past -99 the reserve is spent, so another copy is refused rather than
// silently colliding the way the trimming version did.
test("a suffix that would outgrow the column is refused", async () => {
  const base = "a".repeat(SLUG_INPUT_MAX_LENGTH);
  await seedSlugs([
    base,
    ...Array.from({ length: 98 }, (_, i) => `${base}-${i + 2}`),
  ]);

  await expect(uniqueSlug(base, TYPE)).rejects.toThrow(
    SlugSuffixExhaustedError
  );
});

test("a shorter base has room for suffixes past the reserve", async () => {
  await seedSlugs(["a", ...Array.from({ length: 99 }, (_, i) => `a-${i + 2}`)]);

  expect(await uniqueSlug("a", TYPE)).toBe("a-101");
});

test("a concurrent insert is caught by the unique index, since the check is read-then-write", async () => {
  const [first, second] = await Promise.all([
    uniqueSlug("about", TYPE),
    uniqueSlug("about", TYPE),
  ]);

  expect([first, second]).toEqual(["about", "about"]);

  const results = await Promise.allSettled([
    createPage({ slug: first, content: [], authorId: AUTHOR, pageType: TYPE }),
    createPage({ slug: second, content: [], authorId: AUTHOR, pageType: TYPE }),
  ]);

  expect(results.filter((row) => row.status === "rejected")).toHaveLength(1);
});
