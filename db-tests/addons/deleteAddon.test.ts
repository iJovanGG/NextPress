import { existsSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { createTempAddonRoot } from "./tempAddonRoot";

const world = vi.hoisted(() => ({ multi: true, folderFailsOnce: false }));

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("NextPress/sync/instanceId", () => ({ getInstanceId: () => "A" }));
vi.mock("NextPress/config/runtime", () => ({ isMultiInstance: () => world.multi }));

const storage = vi.hoisted(() => ({
  deleted: [] as string[],
  failKey: undefined as string | undefined,
}));
vi.mock("NextPress/media/storage", () => ({
  readPrivateObject: async () => {},
  deletePrivateObject: async (key: string) => {
    if (key === storage.failKey) throw new Error("storage down");
    storage.deleted.push(key);
  },
}));

// The disk is the boundary a test cannot make fail on every platform, so one
// folder removal can be told to fail.
vi.mock("NextPress/addons/managers/diskManager", async (importActual) => {
  const actual = await importActual<typeof import("NextPress/addons/managers/diskManager")>();
  return {
    ...actual,
    removeAddonFolder: async (...args: Parameters<typeof actual.removeAddonFolder>) => {
      if (world.folderFailsOnce) {
        world.folderFailsOnce = false;
        throw new Error("EBUSY: folder is locked");
      }
      return actual.removeAddonFolder(...args);
    },
  };
});

const addonRoot = createTempAddonRoot("delete");

const { activatePlugin, activateTheme } = await import("NextPress/addons/managers/addonManager");
const { deletePlugin, deleteTheme } = await import("NextPress/addons/managers/deleteManager");
const {
  applyPluginDeletedPayload,
  applyThemeDeletedPayload,
  queuedAddons,
  reconcilePlugin,
  reconcileTheme,
  settleAddonQueue,
} = await import("NextPress/addons/addonReconciler");
const { drainOutbox } = await import("NextPress/sync/outbox");
const { addons } = await import("NextPress/db/schema/addons");
const { outboxEvents } = await import("NextPress/db/schema/outboxEvents");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");

function writeFolder(name = "shop"): void {
  addonRoot.writeManifest("plugin", name, {
    version: "1.0.0",
    label: name,
    pageTypes: [{ name: `${name}item`, label: name, slug: `${name}item` }],
  });
}

function folderExists(name = "shop"): boolean {
  return existsSync(addonRoot.addonFolder("plugin", name));
}

function writeTheme(name = "skin"): void {
  addonRoot.writeManifest("theme", name, { version: "1.0.0", label: name });
}

function themeFolderExists(name = "skin"): boolean {
  return existsSync(addonRoot.addonFolder("theme", name));
}

async function uploadedTheme(name: string, version: string, status: "active" | "inactive" = "inactive") {
  await testDb.insert(addons).values({
    name,
    type: "theme",
    version,
    sha: `sha-${name}-${version}`,
    downloadLocation: `addons/theme/${name}/${version}.zip`,
    status,
  });
}

async function shippedRecord(name: string, status: "active" | "inactive" = "inactive") {
  await testDb.insert(addons).values({ name, type: "plugin", version: "1.0.0", status });
}

async function uploadedRecord(name: string, version: string, status: "active" | "inactive" = "inactive") {
  await testDb.insert(addons).values({
    name,
    type: "plugin",
    version,
    sha: `sha-${name}-${version}`,
    downloadLocation: `addons/plugin/${name}/${version}.zip`,
    status,
  });
}

function registeredPageTypes(name = "shop"): string[] {
  return nextpressRegistries.pageTypes.ownedBy(`plugin:${name}`).pageTypes.map((type) => type.name);
}

async function events() {
  return testDb.select().from(outboxEvents);
}

beforeEach(async () => {
  await truncateAll();
  world.multi = true;
  world.folderFailsOnce = false;
  storage.deleted.length = 0;
  storage.failKey = undefined;
  addonRoot.clear();
  await reconcilePlugin("shop");
  await reconcilePlugin("other");
  await reconcileTheme("skin");
});

afterAll(async () => {
  await closeTestDb();
  addonRoot.remove();
  vi.restoreAllMocks();
});

test("delete removes every record, every zip, and the folder, and records one event", async () => {
  writeFolder();
  await shippedRecord("shop");
  await uploadedRecord("shop", "1.1.0");
  await uploadedRecord("shop", "1.2.0");

  const result = await deletePlugin("shop");

  expect(result).toMatchObject({ ok: true });
  expect(await testDb.select().from(addons)).toEqual([]);
  expect(storage.deleted.sort()).toEqual(["addons/plugin/shop/1.1.0.zip", "addons/plugin/shop/1.2.0.zip"]);
  expect(folderExists()).toBe(false);
  expect(await events()).toEqual([
    expect.objectContaining({ channel: "pluginDeleted", payload: { name: "shop" } }),
  ]);
});

test("delete of a plugin with only uploaded versions and no folder succeeds", async () => {
  await uploadedRecord("shop", "1.1.0");

  expect(await deletePlugin("shop")).toMatchObject({ ok: true });
  expect(await testDb.select().from(addons)).toEqual([]);
  expect(storage.deleted).toEqual(["addons/plugin/shop/1.1.0.zip"]);
});

test("delete of a missing plugin removes its record", async () => {
  await shippedRecord("shop");

  expect(await deletePlugin("shop")).toMatchObject({ ok: true });
  expect(await testDb.select().from(addons)).toEqual([]);
});

test("delete of a shipped plugin that was never activated removes its folder and tells the other pods", async () => {
  writeFolder();

  expect(await deletePlugin("shop")).toMatchObject({ ok: true });
  expect(folderExists()).toBe(false);
  expect(await events()).toHaveLength(1);
});

test("delete of an active plugin is refused and changes nothing", async () => {
  writeFolder();
  await shippedRecord("shop", "active");
  await uploadedRecord("shop", "1.1.0");

  const result = await deletePlugin("shop");

  expect(result).toMatchObject({ ok: false, error: expect.stringContaining("active") });
  expect(await testDb.select().from(addons)).toHaveLength(2);
  expect(folderExists()).toBe(true);
  expect(storage.deleted).toEqual([]);
  expect(await events()).toEqual([]);
});

test("delete waits for a running activation and then refuses", async () => {
  writeFolder();
  await shippedRecord("shop");

  // A second connection activates the addon and has not committed yet.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const activation = testDb.transaction(async (tx) => {
    await tx.update(addons).set({ status: "active" }).where(eq(addons.name, "shop"));
    await held;
  });
  await new Promise((resolve) => setTimeout(resolve, 100));

  const deletion = deletePlugin("shop");
  await new Promise((resolve) => setTimeout(resolve, 200));
  release();
  await activation;

  expect(await deletion).toMatchObject({ ok: false, error: expect.stringContaining("active") });
  expect(await testDb.select().from(addons)).toHaveLength(1);
  expect(folderExists()).toBe(true);
  expect(await events()).toEqual([]);
});

test("delete of a name with no records and no folder is refused", async () => {
  const result = await deletePlugin("never-installed");

  expect(result).toMatchObject({ ok: false, error: expect.stringContaining("not installed") });
  expect(await events()).toEqual([]);
});

test("delete leaves the other plugins alone", async () => {
  writeFolder("shop");
  writeFolder("other");
  await shippedRecord("shop");
  await shippedRecord("other");

  await deletePlugin("shop");

  expect((await testDb.select().from(addons)).map((record) => record.name)).toEqual(["other"]);
  expect(folderExists("other")).toBe(true);
});

test("a failed zip delete is logged and does not stop the delete", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await uploadedRecord("shop", "1.1.0");
  await uploadedRecord("shop", "1.2.0");
  storage.failKey = "addons/plugin/shop/1.1.0.zip";

  expect(await deletePlugin("shop")).toMatchObject({ ok: true });
  expect(storage.deleted).toEqual(["addons/plugin/shop/1.2.0.zip"]);
  expect(warn).toHaveBeenCalled();
  expect(await testDb.select().from(addons)).toEqual([]);
});

test("a folder that cannot be removed is reported, and a second delete removes it", async () => {
  writeFolder();
  await shippedRecord("shop");
  world.folderFailsOnce = true;

  const first = await deletePlugin("shop");

  expect(first).toMatchObject({
    ok: false,
    error: expect.stringContaining("Deleted \"shop\", but its folder could not be removed: EBUSY"),
  });
  expect(await testDb.select().from(addons)).toEqual([]);
  expect(folderExists()).toBe(true);

  expect(await deletePlugin("shop")).toMatchObject({ ok: true });
  expect(folderExists()).toBe(false);
});

test("a single instance records no event", async () => {
  world.multi = false;
  writeFolder();
  await shippedRecord("shop");

  await deletePlugin("shop");

  expect(await events()).toEqual([]);
});

test("another pod unregisters the plugin and removes its folder", async () => {
  writeFolder();
  await activatePlugin("shop");
  expect(registeredPageTypes()).toEqual(["shopitem"]);
  await testDb.delete(addons);

  applyPluginDeletedPayload({ name: "shop" });
  await settleAddonQueue();

  expect(registeredPageTypes()).toEqual([]);
  expect(folderExists()).toBe(false);
  expect(queuedAddons()).toEqual([]);
});

test("another pod keeps a failed folder removal queued and finishes it on the next event", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  writeFolder();
  world.folderFailsOnce = true;

  applyPluginDeletedPayload({ name: "shop" });
  await settleAddonQueue();
  expect(queuedAddons()).toEqual(["plugin:shop"]);
  expect(folderExists()).toBe(true);

  applyPluginDeletedPayload({ name: "shop" });
  await settleAddonQueue();
  expect(queuedAddons()).toEqual([]);
  expect(folderExists()).toBe(false);
});

test("a bad delete payload never throws", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});

  expect(() => applyPluginDeletedPayload("not an addon")).not.toThrow();
  expect(() => applyThemeDeletedPayload(null)).not.toThrow();
  expect(queuedAddons()).toEqual([]);
});

test("delete of a theme removes its records, zips, and folder, and records one event", async () => {
  writeTheme();
  await uploadedTheme("skin", "1.1.0");
  await uploadedTheme("skin", "1.2.0");

  expect(await deleteTheme("skin")).toMatchObject({ ok: true });
  expect(await testDb.select().from(addons)).toEqual([]);
  expect(storage.deleted.sort()).toEqual(["addons/theme/skin/1.1.0.zip", "addons/theme/skin/1.2.0.zip"]);
  expect(themeFolderExists()).toBe(false);
  expect(await events()).toEqual([
    expect.objectContaining({ channel: "themeDeleted", payload: { name: "skin" } }),
  ]);
});

test("delete of a theme with a folder that cannot be removed is reported, and a second delete removes it", async () => {
  writeTheme();
  await uploadedTheme("skin", "1.1.0");
  world.folderFailsOnce = true;

  expect(await deleteTheme("skin")).toMatchObject({
    ok: false,
    error: expect.stringContaining("folder could not be removed"),
  });
  expect(themeFolderExists()).toBe(true);

  expect(await deleteTheme("skin")).toMatchObject({ ok: true });
  expect(themeFolderExists()).toBe(false);
});

test("another pod unregisters the theme and removes its folder", async () => {
  writeTheme();
  await activateTheme("skin");
  expect(nextpressRegistries.theme.active()?.name).toBe("skin");
  await testDb.delete(addons);

  applyThemeDeletedPayload({ name: "skin" });
  await settleAddonQueue();

  expect(nextpressRegistries.theme.active()?.name).not.toBe("skin");
  expect(themeFolderExists()).toBe(false);
});

test("the outbox applies a delete event from another pod for a plugin and a theme", async () => {
  writeFolder();
  writeTheme();
  await testDb.insert(outboxEvents).values([
    { instanceId: "B", channel: "pluginDeleted", payload: { name: "shop" } },
    { instanceId: "B", channel: "themeDeleted", payload: { name: "skin" } },
  ]);

  await drainOutbox();
  await settleAddonQueue();

  expect(folderExists()).toBe(false);
  expect(themeFolderExists()).toBe(false);
});
