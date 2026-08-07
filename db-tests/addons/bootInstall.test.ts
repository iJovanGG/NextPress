import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { strToU8, zipSync } from "fflate";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { createTempAddonRoot } from "./tempAddonRoot";

const world = vi.hoisted(() => ({ multi: true }));

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("NextPress/sync/instanceId", () => ({ getInstanceId: () => "A" }));
vi.mock("NextPress/config/runtime", () => ({ isMultiInstance: () => world.multi }));

const storage = vi.hoisted(() => ({ objects: new Map<string, Buffer>() }));
vi.mock("NextPress/media/storage", async () => {
  const { Readable } = await import("node:stream");
  return {
    readPrivateObject: async (key: string) => {
      const bytes = storage.objects.get(key);
      if (!bytes) throw new Error("no such object");
      return Readable.from(bytes);
    },
  };
});

const addonRoot = createTempAddonRoot("boot");

const { addons } = await import("NextPress/db/schema/addons");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");

const shopDir = addonRoot.addonFolder("plugin", "shop");
const pluginsDir = path.dirname(shopDir);

function manifestOf(version: string, pageType: string): Record<string, unknown> {
  return {
    name: "shop",
    type: "plugin",
    version,
    label: "Shop",
    pageTypes: [{ name: pageType, label: pageType, slug: pageType }],
  };
}

function writeShipped(version: string): void {
  addonRoot.writeManifest("plugin", "shop", manifestOf(version, "shipped"));
}

function folderVersion(): string {
  return JSON.parse(readFileSync(path.join(shopDir, "manifest.json"), "utf8")).version;
}

async function activeUpload(version: string, withObject = true): Promise<void> {
  const bytes = Buffer.from(zipSync({ "manifest.json": strToU8(JSON.stringify(manifestOf(version, "uploaded"))) }));
  const key = `shop-${version}.zip`;
  if (withObject) storage.objects.set(key, bytes);
  await testDb.insert(addons).values({
    name: "shop",
    type: "plugin",
    version,
    nameLabel: "Shop",
    sha: createHash("sha256").update(bytes).digest("hex"),
    downloadLocation: key,
    status: "active",
  });
}

// init loads once per module, so each boot is a fresh module graph.
async function boot() {
  vi.resetModules();
  const { init } = await import("NextPress/addons/managers/bootManager");
  await init();
  const { queuedAddons, settleAddonQueue } = await import("NextPress/addons/addonReconciler");
  return {
    pageTypes: () => nextpressRegistries.pageTypes.ownedBy("plugin:shop").pageTypes.map((type) => type.name),
    queuedAddons,
    settleAddonQueue,
  };
}

beforeEach(async () => {
  await truncateAll();
  storage.objects.clear();
  world.multi = true;
  // The registries live on globalThis, so they outlive the module resets.
  nextpressRegistries.pageTypes.unregisterAddon("plugin:shop");
  globalThis.__NEXTPRESS_REGISTERED_ADDONS__?.clear();
  addonRoot.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterAll(async () => {
  await closeTestDb();
  addonRoot.remove();
  vi.restoreAllMocks();
});

test("an active uploaded version replaces a shipped folder with a higher version", async () => {
  writeShipped("5.0.0");
  await activeUpload("2.0.0");

  const booted = await boot();

  expect(folderVersion()).toBe("2.0.0");
  expect(booted.pageTypes()).toEqual(["uploaded"]);
});

test("a failed download skips the addon, keeps the shipped folder unloaded and queues it", async () => {
  writeShipped("5.0.0");
  await activeUpload("2.0.0", false);

  const booted = await boot();
  await booted.settleAddonQueue();

  expect(folderVersion()).toBe("5.0.0");
  expect(booted.pageTypes()).toEqual([]);
  expect(booted.queuedAddons()).toEqual(["plugin:shop"]);
});

test("a failed download is queued in single-instance mode too", async () => {
  world.multi = false;
  writeShipped("5.0.0");
  await activeUpload("2.0.0", false);

  const booted = await boot();
  await booted.settleAddonQueue();

  expect(booted.queuedAddons()).toEqual(["plugin:shop"]);
});

test("leftover staging and old-copy folders are deleted", async () => {
  mkdirSync(path.join(pluginsDir, ".staging-shop-ab12"), { recursive: true });
  mkdirSync(path.join(pluginsDir, ".old-shop-ab12"), { recursive: true });

  await boot();

  expect(existsSync(path.join(pluginsDir, ".staging-shop-ab12"))).toBe(false);
  expect(existsSync(path.join(pluginsDir, ".old-shop-ab12"))).toBe(false);
});

test("the shipped row is not updated from disk while an uploaded version is active", async () => {
  writeShipped("5.0.0");
  await testDb.insert(addons).values({ name: "shop", type: "plugin", version: "1.0.0", status: "inactive" });
  await activeUpload("2.0.0");

  await boot();

  const [shipped] = await testDb.select().from(addons).where(eq(addons.version, "1.0.0"));
  expect(shipped.version).toBe("1.0.0");
  expect(folderVersion()).toBe("2.0.0");
});
