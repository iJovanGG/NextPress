import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { createTempAddonRoot } from "./tempAddonRoot";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const addonRoot = createTempAddonRoot("shipped");
addonRoot.writeManifest("plugin", "blog", { version: "0.1.0" });
addonRoot.writeManifest("plugin", "testplugin", { version: "0.1.0" });

const { activatePlugin, deactivatePlugin } = await import(
  "NextPress/addons/managers/addonManager"
);
const { init } = await import("NextPress/addons/managers/bootManager");
const { addons } = await import("NextPress/db/schema/addons");

beforeEach(truncateAll);
afterAll(async () => {
  addonRoot.remove();
  await closeTestDb();
});

// "blog" is a shipped plugin at version 0.1.0.
async function seedUploaded(version: string) {
  await testDb.insert(addons).values({
    name: "blog",
    type: "plugin",
    version,
    sha: "abc",
    downloadLocation: `addons/plugin/blog/${version}/abc.zip`,
    status: "inactive",
  });
}

test("boot updates the version of the shipped row in place", async () => {
  await testDb
    .insert(addons)
    .values({ name: "blog", type: "plugin", version: "0.0.1", status: "active" });

  await init();

  const rows = await testDb.select().from(addons).where(eq(addons.type, "plugin"));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ name: "blog", version: "0.1.0", status: "active" });
});

test("activation creates the shipped row beside an uploaded version", async () => {
  await seedUploaded("0.2.0");

  expect(await activatePlugin("blog")).toMatchObject({ ok: true });

  const rows = await testDb.select().from(addons);
  expect(rows).toHaveLength(2);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ version: "0.2.0", status: "inactive" }),
      expect.objectContaining({ version: "0.1.0", status: "active" }),
    ])
  );
});

test("deactivate keeps the uploaded row", async () => {
  await seedUploaded("0.2.0");
  await activatePlugin("blog");

  expect(await deactivatePlugin("blog")).toMatchObject({ ok: true });
  const rows = await testDb.select().from(addons);
  expect(rows).toHaveLength(2);
  expect(rows.every((row) => row.status === "inactive")).toBe(true);
});

test("the uploaded versions of a name list as one card", async () => {
  const { listPlugins } = await import("NextPress/addons/managers/listingManager");
  await seedUploaded("0.2.0");
  await seedUploaded("0.3.0");

  const blog = (await listPlugins()).filter((listing) => listing.name === "blog");

  expect(blog).toHaveLength(1);
  expect(blog[0]).toMatchObject({ kind: "disk", offer: { version: "0.3.0" } });
});

test("boot updates the version of an inactive shipped row too", async () => {
  await testDb
    .insert(addons)
    .values({ name: "testplugin", type: "plugin", version: "0.0.1", status: "inactive" });

  // init loads once per module, so this test boots a fresh one.
  vi.resetModules();
  const { init: bootAgain } = await import("NextPress/addons/managers/bootManager");
  await bootAgain();

  const [row] = await testDb.select().from(addons).where(eq(addons.name, "testplugin"));
  expect(row.version).toBe("0.1.0");
});

test("boot goes on when an uploaded record already holds the shipped version", async () => {
  await seedUploaded("0.1.0");
  await testDb
    .insert(addons)
    .values({ name: "blog", type: "plugin", version: "0.0.1", status: "active" });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  vi.resetModules();
  const { init: bootAgain } = await import("NextPress/addons/managers/bootManager");
  await expect(bootAgain()).resolves.toBeUndefined();

  expect(warn).toHaveBeenCalledWith(expect.stringContaining("could not store the new version"));
  warn.mockRestore();
});
