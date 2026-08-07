import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { strToU8, zipSync, type Zippable } from "fflate";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { createTempAddonRoot } from "./tempAddonRoot";

const world = vi.hoisted(() => ({ multi: true }));

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("NextPress/sync/instanceId", () => ({ getInstanceId: () => "A" }));
vi.mock("NextPress/config/runtime", () => ({ isMultiInstance: () => world.multi }));

const storage = vi.hoisted(() => ({
  objects: new Map<string, Buffer>(),
  downloads: [] as string[],
}));
vi.mock("NextPress/media/storage", async () => {
  const { Readable } = await import("node:stream");
  return {
    readPrivateObject: async (key: string) => {
      storage.downloads.push(key);
      return Readable.from(storage.objects.get(key)!);
    },
  };
});

const addonRoot = createTempAddonRoot("sync");

const { activatePlugin, activateTheme, deactivatePlugin } = await import("NextPress/addons/managers/addonManager");
const { installPlugin } = await import("NextPress/addons/managers/installManager");
const {
  applyPluginChangedPayload,
  applyThemeChangedPayload,
  queuedAddons,
  reconcilePlugin,
  reconcileTheme,
  resyncPlugins,
  resyncThemes,
  settleAddonQueue,
} = await import("NextPress/addons/addonReconciler");
const { addons } = await import("NextPress/db/schema/addons");
const { outboxEvents } = await import("NextPress/db/schema/outboxEvents");
const { routes } = await import("NextPress/db/schema/routes");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");
const { pageTypeRootTargetType } = await import("NextPress/routing/routeTypes");


function manifestOf(version: string, pageType: string): Record<string, unknown> {
  return {
    name: "shop",
    type: "plugin",
    version,
    label: "Shop",
    pageTypes: [{ name: pageType, label: pageType, slug: pageType }],
  };
}

function writeFolder(version: string, pageType = "shopitem"): void {
  addonRoot.writeManifest("plugin", "shop", manifestOf(version, pageType));
}

function writeTheme(name: string): void {
  addonRoot.writeManifest("theme", name, { version: "1.0.0" });
}

function folderVersion(): string | undefined {
  const file = path.join(addonRoot.addonFolder("plugin", "shop"), "manifest.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).version : undefined;
}

// An uploaded row and its zip in the object store, as an upload leaves them.
async function uploadRow(version: string, status: "active" | "inactive", pageType = "shopitem") {
  const files: Zippable = { "manifest.json": strToU8(JSON.stringify(manifestOf(version, pageType))) };
  const bytes = Buffer.from(zipSync(files));
  const key = `shop-${version}.zip`;
  storage.objects.set(key, bytes);
  await testDb.insert(addons).values({
    name: "shop",
    type: "plugin",
    version,
    nameLabel: "Shop",
    sha: createHash("sha256").update(bytes).digest("hex"),
    downloadLocation: key,
    status,
  });
}

function registeredPageTypes(): string[] {
  return nextpressRegistries.pageTypes.ownedBy("plugin:shop").pageTypes.map((type) => type.name);
}

async function events() {
  return testDb.select().from(outboxEvents);
}

beforeEach(async () => {
  await truncateAll();
  world.multi = true;
  storage.objects.clear();
  storage.downloads.length = 0;
  addonRoot.clear();
  await reconcilePlugin("shop");
  await reconcileTheme("skin-one");
  await reconcileTheme("skin-two");
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await closeTestDb();
  addonRoot.remove();
  vi.restoreAllMocks();
});

test("activate and deactivate each record one event", async () => {
  writeFolder("1.0.0");

  await activatePlugin("shop");
  expect(await events()).toHaveLength(1);
  expect(await events()).toEqual([
    expect.objectContaining({ channel: "pluginChanged", payload: { name: "shop" } }),
  ]);

  await deactivatePlugin("shop");
  expect(await events()).toHaveLength(2);
});

test("an install and an update each record one event", async () => {
  await uploadRow("1.0.0", "inactive");
  await installPlugin("shop");
  expect(await events()).toHaveLength(1);

  await uploadRow("2.0.0", "inactive", "shopthing");
  await installPlugin("shop");
  expect(await events()).toHaveLength(2);
});

test("a failed activation records no event", async () => {
  writeFolder("1.0.0");
  await testDb
    .insert(routes)
    .values({ slug: "shopitem", targetType: pageTypeRootTargetType("shopitem"), targetId: 99 });

  expect(await activatePlugin("shop")).toMatchObject({ ok: false });
  expect(await events()).toEqual([]);
});

test("a single instance records no event", async () => {
  world.multi = false;
  writeFolder("1.0.0");

  await activatePlugin("shop");

  expect(await events()).toEqual([]);
});

test("a theme switch records one event with the new theme", async () => {
  writeTheme("skin-one");
  writeTheme("skin-two");
  await activateTheme("skin-one");
  await testDb.delete(outboxEvents);

  await activateTheme("skin-two");

  expect(await events()).toEqual([
    expect.objectContaining({ channel: "themeChanged", payload: { name: "skin-two" } }),
  ]);
});

test("a pod without the active version installs it", async () => {
  await uploadRow("1.0.0", "active");

  await reconcilePlugin("shop");

  expect(folderVersion()).toBe("1.0.0");
  expect(registeredPageTypes()).toEqual(["shopitem"]);
});

test("a pod with the folder registers the active addon", async () => {
  writeFolder("1.0.0");
  await testDb.insert(addons).values({ name: "shop", type: "plugin", version: "1.0.0", status: "active" });

  await reconcilePlugin("shop");

  expect(registeredPageTypes()).toEqual(["shopitem"]);
});

test("a pod unregisters an addon no row has active", async () => {
  writeFolder("1.0.0");
  await activatePlugin("shop");
  await testDb.update(addons).set({ status: "inactive" });

  await reconcilePlugin("shop");

  expect(registeredPageTypes()).toEqual([]);
});

test("a pod unregisters the theme registered now before it registers the new one", async () => {
  writeTheme("skin-one");
  writeTheme("skin-two");
  await activateTheme("skin-one");
  await testDb.update(addons).set({ status: "inactive" }).where(eq(addons.name, "skin-one"));
  await testDb.insert(addons).values({ name: "skin-two", type: "theme", version: "1.0.0", status: "active" });

  await reconcileTheme("skin-two");

  expect(nextpressRegistries.theme.active()?.name).toBe("skin-two");
});

test("a failed reconcile keeps the current version and works on the second call", async () => {
  writeFolder("1.0.0");
  await activatePlugin("shop");
  await testDb.update(addons).set({ status: "inactive" });
  await uploadRow("2.0.0", "active", "shopthing");
  const [blocker] = await testDb
    .insert(routes)
    .values({ slug: "shopthing", targetType: pageTypeRootTargetType("shopthing"), targetId: 99 })
    .returning();

  await expect(reconcilePlugin("shop")).rejects.toThrow();
  expect(folderVersion()).toBe("1.0.0");
  expect(registeredPageTypes()).toEqual(["shopitem"]);

  await testDb.delete(routes).where(eq(routes.id, blocker.id));
  await reconcilePlugin("shop");

  expect(folderVersion()).toBe("2.0.0");
  expect(registeredPageTypes()).toEqual(["shopthing"]);
});

test("two quick updates install only the newest version", async () => {
  await uploadRow("1.0.0", "inactive");
  await uploadRow("2.0.0", "inactive");
  await uploadRow("3.0.0", "active");

  applyPluginChangedPayload({ name: "shop" });
  applyPluginChangedPayload({ name: "shop" });
  await settleAddonQueue();

  expect(storage.downloads).toEqual(["shop-3.0.0.zip"]);
  expect(folderVersion()).toBe("3.0.0");
});

test("apply queues the addon and never throws", async () => {
  expect(() => applyPluginChangedPayload("not an addon")).not.toThrow();
  expect(() => applyThemeChangedPayload({ type: "theme" })).not.toThrow();
  expect(queuedAddons()).toEqual([]);
});

test("a failed addon stays queued and is tried again after 10 seconds", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  await uploadRow("1.0.0", "active");
  storage.objects.delete("shop-1.0.0.zip");

  applyPluginChangedPayload({ name: "shop" });
  await settleAddonQueue();
  expect(queuedAddons()).toEqual(["plugin:shop"]);
  expect(folderVersion()).toBeUndefined();

  const bytes = Buffer.from(zipSync({ "manifest.json": strToU8(JSON.stringify(manifestOf("1.0.0", "shopitem"))) }));
  storage.objects.set("shop-1.0.0.zip", bytes);
  await testDb.update(addons).set({ sha: createHash("sha256").update(bytes).digest("hex") });

  await vi.advanceTimersByTimeAsync(10_000);
  await settleAddonQueue();

  expect(queuedAddons()).toEqual([]);
  expect(folderVersion()).toBe("1.0.0");
});

test("a resync queues every addon that has a row", async () => {
  // Active with no folder: neither can be reconciled, so both stay queued.
  vi.spyOn(console, "error").mockImplementation(() => {});
  await testDb.insert(addons).values([
    { name: "a-one", type: "plugin", version: "1.0.0", status: "active" },
    { name: "a-two", type: "theme", version: "1.0.0", status: "active" },
  ]);

  await resyncPlugins();
  await resyncThemes();
  await settleAddonQueue();

  expect(queuedAddons().sort()).toEqual(["plugin:a-one", "theme:a-two"]);
});
