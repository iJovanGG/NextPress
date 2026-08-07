import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, truncateAll } from "../client";

// The returned keys are the caller's only signal of what was actually present,
// and that is a fact about the rows rather than about the statement.
vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const {
  upsertSiteOptions,
  deleteSiteOptions,
  findSiteOption,
  listSiteOptions,
} = await import("NextPress/db/queries/siteOptions");

beforeEach(truncateAll);
afterAll(closeTestDb);

test("the deleted keys are returned, so a caller knows which were actually present", async () => {
  await upsertSiteOptions([
    { key: "a", value: "1" },
    { key: "b", value: "2" },
  ]);

  expect((await deleteSiteOptions(["a", "b"])).sort()).toEqual(["a", "b"]);
});

test("a key that was never there is absent from the result rather than an error", async () => {
  await upsertSiteOptions([{ key: "a", value: "1" }]);

  expect(await deleteSiteOptions(["a", "never"])).toEqual(["a"]);
});

test("no keys deletes nothing", async () => {
  await upsertSiteOptions([{ key: "a", value: "1" }]);

  expect(await deleteSiteOptions([])).toEqual([]);
  expect(await listSiteOptions()).toHaveLength(1);
});

test("an unnamed key survives a delete of its neighbour", async () => {
  await upsertSiteOptions([
    { key: "a", value: "1" },
    { key: "b", value: "2" },
  ]);

  await deleteSiteOptions(["a"]);

  expect(await findSiteOption("a")).toBeUndefined();
  expect(await findSiteOption("b")).toMatchObject({ value: "2" });
});
