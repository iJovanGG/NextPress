import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { createTempAddonRoot } from "./tempAddonRoot";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const addonRoot = createTempAddonRoot("themes");
addonRoot.writeManifest("plugin", "blog", { version: "0.1.0" });

vi.mock("NextPress/media/storage", () => ({ deletePrivateObject: async () => {} }));

const { activatePlugin, DEFAULT_THEME } = await import("NextPress/addons/managers/addonManager");
const { deletePlugin, deleteTheme } = await import("NextPress/addons/managers/deleteManager");
const { addons } = await import("NextPress/db/schema/addons");

async function seed(
  name: string,
  type: "plugin" | "theme",
  status: "active" | "inactive"
): Promise<void> {
  await testDb.insert(addons).values({ name, type, status });
}

beforeEach(truncateAll);
afterAll(async () => {
  addonRoot.remove();
  await closeTestDb();
});

test("a plugin may take a name a theme row holds", async () => {
  // "blog" is a plugin on disk.
  await seed("blog", "theme", "inactive");

  expect(await activatePlugin("blog")).toMatchObject({ ok: true });

  const rows = await testDb.select().from(addons);
  expect(rows).toHaveLength(2);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: "blog", type: "theme", status: "inactive" }),
      expect.objectContaining({ name: "blog", type: "plugin", status: "active" }),
    ])
  );
});

test("the default theme is never deleted", async () => {
  await seed(DEFAULT_THEME, "theme", "inactive");

  expect(await deleteTheme(DEFAULT_THEME)).toMatchObject({ ok: false });
  expect(await testDb.select().from(addons)).toHaveLength(1);
});

test("an active theme is not deleted", async () => {
  await seed("live-theme", "theme", "active");

  expect(await deleteTheme("live-theme")).toMatchObject({ ok: false });
  expect(await testDb.select().from(addons)).toHaveLength(1);
});

test("a missing inactive theme is deleted", async () => {
  await seed("ghost-theme", "theme", "inactive");

  expect(await deleteTheme("ghost-theme")).toMatchObject({ ok: true });
  expect(await testDb.select().from(addons)).toEqual([]);
});

test("each delete only reaches records of its own type", async () => {
  await seed("ghost-theme", "theme", "inactive");
  await seed("ghost-plugin", "plugin", "inactive");

  expect(await deletePlugin("ghost-theme")).toMatchObject({ ok: false });
  expect(await deleteTheme("ghost-plugin")).toMatchObject({ ok: false });
  expect(await testDb.select().from(addons)).toHaveLength(2);
});
