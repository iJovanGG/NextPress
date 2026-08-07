import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";

// Against a real database, because the whole point of this upsert is a single
// statement whose per-key behaviour lives in `excluded` -- a mock could only
// assert the SQL was built, not that each key kept its own value.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const { upsertSiteOptions, findSiteOption, listSiteOptions } = await import(
  "NextPress/db/queries/siteOptions"
);
const { siteOptions } = await import("NextPress/db/schema/siteOptions");

beforeEach(truncateAll);
afterAll(closeTestDb);

async function stored(): Promise<Record<string, unknown>> {
  const rows = await listSiteOptions();
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

test("each key keeps its own value in one statement -- excluded.value is the row that failed to insert, not the first", async () => {
  await testDb.insert(siteOptions).values([
    { key: "a", value: "old-a", updatedAt: new Date() },
    { key: "b", value: "old-b", updatedAt: new Date() },
  ]);

  await upsertSiteOptions([
    { key: "a", value: "1" },
    { key: "b", value: "2" },
  ]);

  expect(await stored()).toEqual({ a: "1", b: "2" });
});

test("an existing key is updated and a new one inserted in the same call", async () => {
  await upsertSiteOptions([{ key: "a", value: "first" }]);
  await upsertSiteOptions([
    { key: "a", value: "second" },
    { key: "b", value: "new" },
  ]);

  expect(await stored()).toEqual({ a: "second", b: "new" });
});

test("no pairs writes nothing", async () => {
  await upsertSiteOptions([{ key: "a", value: "kept" }]);

  await upsertSiteOptions([]);
  expect(await stored()).toEqual({ a: "kept" });
});

test("updatedAt advances on an update", async () => {
  await testDb
    .insert(siteOptions)
    .values({ key: "a", value: "old", updatedAt: new Date(2020, 0, 1) });

  await upsertSiteOptions([{ key: "a", value: "new" }]);

  const [row] = await testDb.select().from(siteOptions);
  expect(row.updatedAt.getFullYear()).toBeGreaterThan(2020);
});

test("a value is stored verbatim, so a control that round-trips an empty string gets one back", async () => {
  await upsertSiteOptions([{ key: "a", value: "" }]);

  expect(await findSiteOption("a")).toMatchObject({ key: "a", value: "" });
});

// Postgres refuses to let one ON CONFLICT statement touch the same row twice,
// so a caller submitting a key twice gets a rejection rather than a last-wins.
test("a duplicate key within one call is refused rather than resolving to the last value", async () => {
  await expect(
    upsertSiteOptions([
      { key: "a", value: "first" },
      { key: "a", value: "second" },
    ])
  ).rejects.toThrow();

  expect(await stored()).toEqual({});
});

test("findSiteOption reads back what was written, and undefined for a key never written", async () => {
  await upsertSiteOptions([{ key: "a", value: "1" }]);

  expect(await findSiteOption("a")).toMatchObject({ value: "1" });
  expect(await findSiteOption("absent")).toBeUndefined();
});

// postgres-js parses jsonb itself; a second parse would turn "1" into 1.
test("typed values read back with their own type", async () => {
  await upsertSiteOptions([
    { key: "string", value: "1" },
    { key: "number", value: 1 },
    { key: "flag", value: false },
    { key: "object", value: { top: 4, unit: "px" } },
    { key: "list", value: ["a", "b"] },
  ]);

  expect(await stored()).toEqual({
    string: "1",
    number: 1,
    flag: false,
    object: { top: 4, unit: "px" },
    list: ["a", "b"],
  });
});
