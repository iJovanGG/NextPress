import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const {
  deleteAddonRecords,
  findActiveTheme,
  findAddon,
  deactivateAddon,
  listAddonStatuses,
  upsertActiveAddon,
} = await import("NextPress/db/queries/addons");
const { addons } = await import("NextPress/db/schema/addons");

beforeEach(truncateAll);
afterAll(closeTestDb);

test("a plugin and a theme may share a name", async () => {
  await upsertActiveAddon("same", "plugin", {});
  await upsertActiveAddon("same", "theme", {});

  expect(await testDb.select().from(addons)).toHaveLength(2);
  expect(await findAddon("same", "plugin")).toMatchObject({ type: "plugin" });
  expect(await findAddon("same", "theme")).toMatchObject({ type: "theme" });
});

test("a second activation takes the new version", async () => {
  await upsertActiveAddon("blog", "plugin", {});

  await deactivateAddon("blog", "plugin");
  await upsertActiveAddon("blog", "plugin", { version: "2" });

  expect(await findAddon("blog", "plugin")).toMatchObject({ status: "active", version: "2" });
});

test("status and delete reach only the records of that type", async () => {
  await upsertActiveAddon("same", "plugin", {});
  await upsertActiveAddon("same", "theme", {});

  await deactivateAddon("same", "plugin");
  expect(await findActiveTheme()).toMatchObject({ name: "same" });

  await deleteAddonRecords("same", "plugin");
  expect(await listAddonStatuses("same", "plugin")).toEqual([]);
  expect(await listAddonStatuses("same", "theme")).toEqual(["active"]);
  expect(await testDb.select().from(addons)).toHaveLength(1);
});
