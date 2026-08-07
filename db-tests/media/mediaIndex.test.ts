import { afterAll, beforeAll, expect, test } from "vitest";
import { closeTestDb, rawTestSql, seedUser, truncateAll } from "../client";

// Two properties of media_status_created_mime_idx are load-bearing and neither
// is obvious from reading it.
//
// The column order: with mime_type before created_at, an IN list over it is a
// non-equality condition, so created_at can no longer supply the ordering.
//
// The NULLS direction: `order by created_at desc` means DESC NULLS FIRST, so an
// index built NULLS LAST is a different ordering the planner cannot use -- it
// scans the whole index and sorts anyway. That shipped in 0023 and 0024 fixed
// it; without these tests nothing would have caught it.

const ROWS = 60_000;
const AUTHOR = "index-author";

const IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/svg+xml",
];

async function explain(query: string): Promise<string> {
  const rows = await rawTestSql.unsafe(`explain (analyze, costs off) ${query}`);

  return rows.map((row) => Object.values(row)[0]).join("\n");
}

beforeAll(async () => {
  await truncateAll();
  await seedUser(AUTHOR);

  // Enough rows that a sequential scan is genuinely more expensive than the
  // index: at a few dozen rows the planner rightly ignores every index, and
  // the assertions below would prove nothing.
  await rawTestSql.unsafe(`
    insert into media (key, filename, mime_type, size, user_id, status, created_at, variants)
    select
      '2026/09/' || g || '/original.jpg',
      'f' || g || '.jpg',
      (array[${IMAGE_TYPES.map((type) => `'${type}'`).join(",")},'application/pdf'])[1 + (g % 7)],
      1000 + g,
      '${AUTHOR}',
      (array['ready','ready','ready','ready','ready','ready','ready','ready','ready','pending'])[1 + (g % 10)]::media_status,
      now() - (g || ' minutes')::interval,
      '{}'::jsonb
    from generate_series(1, ${ROWS}) g
  `);

  await rawTestSql.unsafe("analyze media");
}, 120_000);

afterAll(closeTestDb);

// What the library's default view runs.
test("the unfiltered listing scans the index in order", async () => {
  const plan = await explain(`
    select id from media
    where status = 'ready'
    order by created_at desc
    limit 20
  `);

  expect(plan).toContain("media_status_created_mime_idx");
  // The index already holds this order; a Sort node would mean it does not.
  expect(plan).not.toContain("Sort");
  expect(plan).not.toContain("Seq Scan");
});

// What a picker configured for images runs. This is the plan that the other
// column order gets wrong.
test("a multi-type filter still scans the index in order", async () => {
  const plan = await explain(`
    select id from media
    where status = 'ready'
      and mime_type in (${IMAGE_TYPES.map((type) => `'${type}'`).join(",")})
    order by created_at desc
    limit 20
  `);

  expect(plan).toContain("media_status_created_mime_idx");
  expect(plan).not.toContain("Sort");
  expect(plan).not.toContain("Seq Scan");
});

test("a single-type filter uses the index", async () => {
  const plan = await explain(`
    select id from media
    where status = 'ready' and mime_type = 'application/pdf'
    order by created_at desc
    limit 20
  `);

  expect(plan).toContain("media_status_created_mime_idx");
  expect(plan).not.toContain("Seq Scan");
});
