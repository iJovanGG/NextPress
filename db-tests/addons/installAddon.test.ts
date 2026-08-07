import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { strToU8, zipSync, type Zippable } from "fflate";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, rawTestSql, testDb, truncateAll } from "../client";
import { createTempAddonRoot } from "./tempAddonRoot";

const world = vi.hoisted(() => ({ multi: false }));

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));
vi.mock("NextPress/sync/instanceId", () => ({ getInstanceId: () => "A" }));
vi.mock("NextPress/config/runtime", () => ({ isMultiInstance: () => world.multi }));

// The object store holds zips by key; a read streams the bytes, and every file the code opens for writing is noted.
const storage = vi.hoisted(() => ({
  objects: new Map<string, Buffer>(),
  downloadPaths: [] as string[],
}));
vi.mock("NextPress/media/storage", async () => {
  const { Readable } = await import("node:stream");
  return { readPrivateObject: async (key: string) => Readable.from(storage.objects.get(key)!) };
});
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  const createWriteStream: typeof fs.createWriteStream = (filePath, options) => {
    if (String(filePath).endsWith("addon.zip")) storage.downloadPaths.push(String(filePath));
    return fs.createWriteStream(filePath, options);
  };
  return { ...fs, default: { ...fs, createWriteStream }, createWriteStream };
});

const addonRoot = createTempAddonRoot("install");

const { activatePlugin, activateTheme } = await import("NextPress/addons/managers/addonManager");
const { installPlugin, installTheme } = await import("NextPress/addons/managers/installManager");
const { addons } = await import("NextPress/db/schema/addons");
const { outboxEvents } = await import("NextPress/db/schema/outboxEvents");
const { routes } = await import("NextPress/db/schema/routes");
const { nextpressRegistries } = await import("NextPress/registries/nextpressRegistries");
const { pageTypeRootTargetType } = await import("NextPress/routing/routeTypes");

const FIXTURES = path.join(import.meta.dirname, "fixtures");
const addonFolder = addonRoot.addonFolder("plugin", "shop");

function manifestFields(version: string, extra: object = {}): Record<string, unknown> {
  return {
    name: "shop",
    type: "plugin",
    version,
    label: "Shop",
    pageTypes: [{ name: "shopitem", label: "Item", slug: "shopitem" }],
    ...extra,
  };
}

function manifestOf(version: string, extra: object = {}): Uint8Array {
  return strToU8(JSON.stringify(manifestFields(version, extra)));
}

// Puts the zip in the object store and its row in the database, as an upload does.
async function upload(files: Zippable, version = "1.0.0", sha?: string): Promise<void> {
  const bytes = Buffer.from(zipSync(files));
  const key = `addons/plugin/shop/${version}/${version}.zip`;
  storage.objects.set(key, bytes);
  await testDb.insert(addons).values({
    name: "shop",
    type: "plugin",
    version,
    nameLabel: "Shop",
    sha: sha ?? createHash("sha256").update(bytes).digest("hex"),
    downloadLocation: key,
    status: "inactive",
  });
}

async function rows() {
  return testDb.select().from(addons);
}

beforeEach(async () => {
  await truncateAll();
  storage.objects.clear();
  storage.downloadPaths.length = 0;
  world.multi = false;
  await rawTestSql.unsafe(`drop table if exists migtest_good; drop table if exists drizzle."__drizzle_migrations_plugin_shop";`);
  addonRoot.clear();
});

afterAll(async () => {
  await closeTestDb();
  addonRoot.remove();
  vi.restoreAllMocks();
});

function expectNothingLeft(): void {
  expect(existsSync(addonFolder)).toBe(false);
  for (const downloaded of storage.downloadPaths) expect(existsSync(downloaded)).toBe(false);
}

test("an install gives the folder, the active row and the registered addon", async () => {
  await upload({ "manifest.json": manifestOf("1.0.0"), "readme.txt": strToU8("hi") });

  const result = await installPlugin("shop");

  expect(result).toMatchObject({ ok: true, message: "Installed Shop 1.0.0" });
  expect(existsSync(path.join(addonFolder, "manifest.json"))).toBe(true);
  expect(existsSync(path.join(addonFolder, "readme.txt"))).toBe(true);
  expect(await rows()).toEqual([expect.objectContaining({ version: "1.0.0", status: "active" })]);
  expect(nextpressRegistries.pageTypes.ownedBy("plugin:shop").pageTypes).toHaveLength(1);
  for (const downloaded of storage.downloadPaths) expect(existsSync(downloaded)).toBe(false);
});

test("an install takes the highest uploaded version", async () => {
  await upload({ "manifest.json": manifestOf("1.0.0") }, "1.0.0");
  await upload({ "manifest.json": manifestOf("1.10.0") }, "1.10.0");
  await upload({ "manifest.json": manifestOf("1.9.0") }, "1.9.0");

  expect(await installPlugin("shop")).toMatchObject({ ok: true });

  const active = (await rows()).filter((row) => row.status === "active");
  expect(active.map((row) => row.version)).toEqual(["1.10.0"]);
});

test("a failed activation leaves no folder, no local zip and an inactive row", async () => {
  await testDb
    .insert(routes)
    .values({ slug: "shopitem", targetType: pageTypeRootTargetType("shopitem"), targetId: 99 });
  await upload({ "manifest.json": manifestOf("1.0.0") });

  const result = await installPlugin("shop");

  expect(result).toMatchObject({ ok: false });
  expectNothingLeft();
  expect((await rows()).map((row) => row.status)).toEqual(["inactive"]);
});

test("a zip whose sha differs from the row is refused", async () => {
  await upload({ "manifest.json": manifestOf("1.0.0") }, "1.0.0", "0".repeat(64));

  const result = await installPlugin("shop");

  expect(result).toMatchObject({ ok: false, error: expect.stringContaining("sha") });
  expectNothingLeft();
});

test("a zip with a .. entry is refused", async () => {
  await upload({ "manifest.json": manifestOf("1.0.0"), "../evil.txt": strToU8("x") });

  expect(await installPlugin("shop")).toMatchObject({ ok: false, error: expect.stringContaining("..") });
  expectNothingLeft();
});

test("a zip with an absolute path is refused", async () => {
  await upload({ "manifest.json": manifestOf("1.0.0"), "/evil.txt": strToU8("x") });

  expect(await installPlugin("shop")).toMatchObject({ ok: false, error: expect.stringContaining("absolute") });
  expectNothingLeft();
});

test("a zip with a symlink is refused", async () => {
  await upload({
    "manifest.json": manifestOf("1.0.0"),
    link: [strToU8("/etc/passwd"), { os: 3, attrs: (0o120777 << 16) >>> 0 }],
  });

  expect(await installPlugin("shop")).toMatchObject({ ok: false, error: expect.stringContaining("symlink") });
  expectNothingLeft();
});

test("a zip whose central directory sum is over 50 MB is refused", async () => {
  await upload({ "manifest.json": manifestOf("1.0.0"), "big.bin": new Uint8Array(51 * 1024 * 1024) });

  expect(await installPlugin("shop")).toMatchObject({ ok: false, error: expect.stringContaining("50") });
  expectNothingLeft();
});

test("a zip with more real bytes than its directory declares is refused", async () => {
  await upload({ "manifest.json": manifestOf("1.0.0"), "big.bin": new Uint8Array(1024 * 1024) });
  const key = [...storage.objects.keys()][0];
  const bytes = storage.objects.get(key)!;
  // The central directory entry of big.bin claims 10 bytes. Its size field is at offset 24.
  const directory = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  const second = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), directory + 4);
  const bigEntry = second === -1 ? directory : second;
  bytes.writeUInt32LE(10, bigEntry + 24);
  const sha = createHash("sha256").update(bytes).digest("hex");
  await testDb.update(addons).set({ sha });

  expect(await installPlugin("shop")).toMatchObject({ ok: false });
  expectNothingLeft();
});

test("an addon with no uploaded version is refused", async () => {
  expect(await installPlugin("shop")).toMatchObject({ ok: false });
});

function writeFolder(version: string, extra: object = {}): void {
  addonRoot.writeManifest("plugin", "shop", manifestFields(version, extra));
}

async function folderVersion(): Promise<string> {
  return JSON.parse(readFileSync(path.join(addonFolder, "manifest.json"), "utf8")).version;
}

async function statusOf(version: string): Promise<string | undefined> {
  return (await rows()).find((row) => row.version === version)?.status;
}

function dotFolders(): string[] {
  return readdirSync(path.dirname(addonFolder)).filter((entry) => entry.startsWith("."));
}

const migrationFiles = (): Zippable => ({
  "migrations/0000_init.sql": readFileSync(path.join(FIXTURES, "migrations-good", "0000_init.sql")),
  "migrations/meta/_journal.json": readFileSync(
    path.join(FIXTURES, "migrations-good", "meta", "_journal.json")
  ),
});

test("install over an inactive folder at a lower version gives the new version active", async () => {
  writeFolder("1.0.0");
  await testDb.insert(addons).values({ name: "shop", type: "plugin", version: "1.0.0", status: "inactive" });
  await upload({ "manifest.json": manifestOf("2.0.0") }, "2.0.0");

  const result = await installPlugin("shop");

  expect(result).toMatchObject({ ok: true, message: "Updated Shop to 2.0.0" });
  expect(await folderVersion()).toBe("2.0.0");
  expect(await statusOf("2.0.0")).toBe("active");
  expect(await statusOf("1.0.0")).toBe("inactive");
  expect(dotFolders()).toEqual([]);
});

test("an update of an active addon unregisters the old version and deletes the old copy", async () => {
  writeFolder("1.0.0", { pageTypes: [{ name: "shopitem", label: "Item", slug: "shopitem" }] });
  expect(await activatePlugin("shop")).toMatchObject({ ok: true });
  await upload(
    {
      "manifest.json": manifestOf("2.0.0", {
        pageTypes: [{ name: "shopthing", label: "Thing", slug: "shopthing" }],
      }),
    },
    "2.0.0"
  );

  const result = await installPlugin("shop");

  expect(result).toMatchObject({ ok: true, message: "Updated Shop to 2.0.0" });
  expect(await folderVersion()).toBe("2.0.0");
  expect(await statusOf("2.0.0")).toBe("active");
  expect(await statusOf("1.0.0")).toBe("inactive");
  expect(nextpressRegistries.pageTypes.ownedBy("plugin:shop").pageTypes.map((type) => type.name)).toEqual([
    "shopthing",
  ]);
  expect(dotFolders()).toEqual([]);
});

test("an update whose activation fails puts the old folder back, rolls back the migrations and records the restore", async () => {
  writeFolder("1.0.0", { pageTypes: [{ name: "shopitem", label: "Item", slug: "shopitem" }] });
  expect(await activatePlugin("shop")).toMatchObject({ ok: true });
  await testDb
    .insert(routes)
    .values({ slug: "shopthing", targetType: pageTypeRootTargetType("shopthing"), targetId: 99 });
  await upload(
    {
      "manifest.json": manifestOf("2.0.0", {
        migrations: "migrations",
        pageTypes: [{ name: "shopthing", label: "Thing", slug: "shopthing" }],
      }),
      ...migrationFiles(),
    },
    "2.0.0"
  );
  world.multi = true;

  const result = await installPlugin("shop");

  expect(result).toMatchObject({ ok: false, error: expect.stringContaining("the old version is active again") });
  expect(await folderVersion()).toBe("1.0.0");
  expect(await statusOf("1.0.0")).toBe("active");
  expect(await statusOf("2.0.0")).toBe("inactive");
  expect(nextpressRegistries.pageTypes.ownedBy("plugin:shop").pageTypes.map((type) => type.name)).toEqual([
    "shopitem",
  ]);
  const [table] = await rawTestSql`select to_regclass('public.migtest_good') as found`;
  expect(table.found).toBeNull();
  expect(dotFolders()).toEqual([]);
  for (const downloaded of storage.downloadPaths) expect(existsSync(downloaded)).toBe(false);
  // The quiet deactivation records nothing, so the restore must tell the other pods.
  expect(await testDb.select().from(outboxEvents)).toEqual([
    expect.objectContaining({ channel: "pluginChanged", payload: { name: "shop" } }),
  ]);
});

test("a theme update keeps one active theme", async () => {
  addonRoot.writeManifest("theme", "skin", { version: "1.0.0", label: "Skin" });
  expect(await activateTheme("skin")).toMatchObject({ ok: true });

  const bytes = Buffer.from(
    zipSync({ "manifest.json": strToU8(JSON.stringify({ name: "skin", type: "theme", version: "2.0.0", label: "Skin" })) })
  );
  storage.objects.set("skin-2", bytes);
  await testDb.insert(addons).values({
    name: "skin",
    type: "theme",
    version: "2.0.0",
    nameLabel: "Skin",
    sha: createHash("sha256").update(bytes).digest("hex"),
    downloadLocation: "skin-2",
    status: "inactive",
  });

  expect(await installTheme("skin")).toMatchObject({ ok: true, message: "Updated Skin to 2.0.0" });

  const active = (await rows()).filter((row) => row.type === "theme" && row.status === "active");
  expect(active.map((row) => row.version)).toEqual(["2.0.0"]);
});
