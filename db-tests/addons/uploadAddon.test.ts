import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { zipSync, strToU8, type Zippable } from "fflate";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeTestDb, testDb, truncateAll } from "../client";
import { createTempAddonRoot } from "./tempAddonRoot";

vi.mock("NextPress/db/client", async () => ({
  db: (await import("../client")).testDb,
}));

const storage = vi.hoisted(() => ({
  putPrivateObject: vi.fn(async (_key: string, _file: string) => {}),
  deletePrivateObject: vi.fn(async (_key: string) => {}),
}));
vi.mock("NextPress/media/storage", () => storage);

// "blog" ships at 0.1.0.
const addonRoot = createTempAddonRoot("upload-root");
addonRoot.writeManifest("plugin", "blog", { version: "0.1.0" });

const { uploadAddon } = await import("NextPress/addons/managers/uploadManager");
const { addons } = await import("NextPress/db/schema/addons");

let dir: string;

beforeEach(async () => {
  await truncateAll();
  storage.putPrivateObject.mockReset();
  storage.deletePrivateObject.mockReset();
  dir = mkdtempSync(path.join(tmpdir(), "np-upload-"));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));
afterAll(async () => {
  addonRoot.remove();
  await closeTestDb();
});

function manifest(overrides: object = {}): string {
  return JSON.stringify({
    name: "shop",
    type: "plugin",
    version: "1.0.0",
    label: "Shop",
    description: "A shop.",
    ...overrides,
  });
}

let zipCount = 0;

function zipFile(files: Zippable): string {
  const file = path.join(dir, `upload-${zipCount++}.zip`);
  writeFileSync(file, zipSync(files));
  return file;
}

const withManifest = (overrides: object = {}, extra: Zippable = {}): string =>
  zipFile({ "manifest.json": strToU8(manifest(overrides)), ...extra });

const NO_OVERRIDE = { override: false };
const OVERRIDE = { override: true };

async function rowsOf(name: string) {
  const rows = await testDb.select().from(addons);
  return rows.filter((row) => row.name === name);
}

test("a valid zip is stored under its key and recorded as inactive", async () => {
  const result = await uploadAddon("plugin", withManifest(), NO_OVERRIDE);

  expect(result).toMatchObject({
    ok: true,
    addon: { name: "shop", type: "plugin", version: "1.0.0", nameLabel: "Shop", status: "inactive" },
  });
  expect(storage.putPrivateObject).toHaveBeenCalledTimes(1);

  const [row] = await rowsOf("shop");
  expect(row.sha).toMatch(/^[0-9a-f]{64}$/);
  expect(row.downloadLocation).toBe(`addons/plugin/shop/1.0.0/${row.sha}.zip`);
  expect(storage.putPrivateObject).toHaveBeenCalledWith(row.downloadLocation, expect.any(String));
});

test("a theme zip uploaded as a theme is recorded", async () => {
  const result = await uploadAddon("theme", withManifest({ type: "theme" }), NO_OVERRIDE);

  expect(result).toMatchObject({ ok: true, addon: { type: "theme" } });
});

test("a zip without manifest.json at the root is rejected", async () => {
  const nested = zipFile({ "shop/manifest.json": strToU8(manifest()) });

  expect(await uploadAddon("plugin", nested, NO_OVERRIDE)).toEqual({
    ok: false,
    error: "manifest.json must be at the zip root",
  });
  expect(storage.putPrivateObject).not.toHaveBeenCalled();
  expect(await testDb.select().from(addons)).toEqual([]);
});

test("a manifest that does not parse is rejected", async () => {
  const broken = zipFile({ "manifest.json": strToU8("{ not json") });

  expect(await uploadAddon("plugin", broken, NO_OVERRIDE)).toMatchObject({ ok: false });
});

test.each([
  ["a name with capitals", { name: "Shop" }],
  ["a name with a slash", { name: "a/b" }],
  ["a name of 65 characters", { name: "a".repeat(65) }],
  ["a missing name", { name: undefined }],
  ["a version that is not semver", { version: "1.0" }],
  ["a missing version", { version: undefined }],
  ["a type that differs from the page", { type: "theme" }],
])("%s is rejected", async (_label, overrides) => {
  const result = await uploadAddon("plugin", withManifest(overrides), NO_OVERRIDE);

  expect(result).toMatchObject({ ok: false });
  expect(storage.putPrivateObject).not.toHaveBeenCalled();
  expect(await testDb.select().from(addons)).toEqual([]);
});

test("a file that is not a zip is rejected", async () => {
  const file = path.join(dir, "plain.zip");
  writeFileSync(file, "not a zip");

  expect(await uploadAddon("plugin", file, NO_OVERRIDE)).toEqual({
    ok: false,
    error: "The file is not a valid zip",
  });
});

test("a failed put writes no row", async () => {
  storage.putPrivateObject.mockRejectedValueOnce(new Error("bucket down"));

  await expect(uploadAddon("plugin", withManifest(), NO_OVERRIDE)).rejects.toThrow("bucket down");
  expect(await testDb.select().from(addons)).toEqual([]);
});

// Zip safety

test("a zip with more than 5,000 entries is rejected", async () => {
  const files: Zippable = { "manifest.json": strToU8(manifest()) };
  for (let index = 0; index < 5000; index++) files[`f/${index}.txt`] = strToU8("");

  const result = await uploadAddon("plugin", zipFile(files), NO_OVERRIDE);

  expect(result).toMatchObject({ ok: false, error: expect.stringContaining("5000 entries") });
  expect(storage.putPrivateObject).not.toHaveBeenCalled();
});

test("a zip that unpacks to more than 50 MB is rejected", async () => {
  // 52 MB of zeros packs to a few KB.
  const bomb = withManifest({}, { "big.bin": new Uint8Array(52 * 1024 * 1024) });

  expect(await uploadAddon("plugin", bomb, NO_OVERRIDE)).toEqual({
    ok: false,
    error: "The zip is larger than 50 MB when unpacked",
  });
  expect(storage.putPrivateObject).not.toHaveBeenCalled();
});

test.each([
  ["an absolute path", "/etc/passwd"],
  ["a drive path", "C:/windows/x.txt"],
  ["a .. segment", "src/../../evil.txt"],
  ["a backslash .. segment", "src\\..\\evil.txt"],
])("an entry with %s is rejected", async (_label, entryPath) => {
  const result = await uploadAddon("plugin", withManifest({}, { [entryPath]: strToU8("x") }), NO_OVERRIDE);

  expect(result).toMatchObject({ ok: false, error: expect.stringContaining(entryPath) });
  expect(storage.putPrivateObject).not.toHaveBeenCalled();
  expect(await testDb.select().from(addons)).toEqual([]);
});

test("a symlink entry is rejected", async () => {
  const link: Zippable = { link: [strToU8("/etc/passwd"), { os: 3, attrs: 0o120777 << 16 }] };

  expect(await uploadAddon("plugin", withManifest({}, link), NO_OVERRIDE)).toEqual({
    ok: false,
    error: '"link" is a symlink',
  });
  expect(storage.putPrivateObject).not.toHaveBeenCalled();
});

test("src and other content are accepted as they are", async () => {
  const extra: Zippable = {
    "src/Widget.tsx": strToU8("export default 1;"),
    "db/migrations/0000.sql": strToU8("select 1;"),
    "notes.txt": strToU8("hi"),
  };

  expect(await uploadAddon("plugin", withManifest({}, extra), NO_OVERRIDE)).toMatchObject({ ok: true });
});

test("a safety reject comes before a manifest reject", async () => {
  const both = zipFile({ "manifest.json": strToU8(manifest({ name: "Bad" })), "../x": strToU8("x") });

  expect(await uploadAddon("plugin", both, NO_OVERRIDE)).toMatchObject({
    ok: false,
    error: expect.stringContaining('".."'),
  });
});

// Existing versions

test("the version of a shipped addon is rejected, with the override on and off", async () => {
  // "blog" ships at 0.1.0.
  const shipped = () => withManifest({ name: "blog", version: "0.1.0" });

  for (const options of [NO_OVERRIDE, OVERRIDE]) {
    expect(await uploadAddon("plugin", shipped(), options)).toEqual({
      ok: false,
      error: "Version 0.1.0 of blog ships with the app",
    });
  }
  expect(await testDb.select().from(addons)).toEqual([]);
});

test("a new version of a shipped addon is accepted", async () => {
  const result = await uploadAddon("plugin", withManifest({ name: "blog", version: "0.2.0" }), NO_OVERRIDE);

  expect(result).toMatchObject({ ok: true, addon: { name: "blog", version: "0.2.0" } });
});

test("an uploaded version is rejected when the override is off", async () => {
  await uploadAddon("plugin", withManifest(), NO_OVERRIDE);

  expect(await uploadAddon("plugin", withManifest({ label: "Changed" }), NO_OVERRIDE)).toEqual({
    ok: false,
    error: "Version 1.0.0 of shop is already uploaded",
  });
  expect(await rowsOf("shop")).toHaveLength(1);
});

test("an active uploaded version is not overridden", async () => {
  await uploadAddon("plugin", withManifest(), NO_OVERRIDE);
  await testDb.update(addons).set({ status: "active" });

  const result = await uploadAddon("plugin", withManifest({ label: "Changed" }), OVERRIDE);

  expect(result).toMatchObject({ ok: false });
  expect((await rowsOf("shop"))[0].nameLabel).toBe("Shop");
});

test("an override replaces the zip, updates the row, and deletes the old object", async () => {
  await uploadAddon("plugin", withManifest(), NO_OVERRIDE);
  const [before] = await rowsOf("shop");

  const result = await uploadAddon(
    "plugin",
    withManifest({ label: "Shop 2", description: "New." }, { "extra.txt": strToU8("new content") }),
    OVERRIDE
  );

  expect(result).toMatchObject({ ok: true });
  const rows = await rowsOf("shop");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ id: before.id, nameLabel: "Shop 2", description: "New." });
  expect(rows[0].sha).not.toBe(before.sha);
  expect(rows[0].downloadLocation).toBe(`addons/plugin/shop/1.0.0/${rows[0].sha}.zip`);
  expect(storage.deletePrivateObject).toHaveBeenCalledWith(before.downloadLocation);
});

test("an override with the same bytes keeps the object", async () => {
  const file = withManifest();
  await uploadAddon("plugin", file, NO_OVERRIDE);

  expect(await uploadAddon("plugin", file, OVERRIDE)).toMatchObject({ ok: true });
  expect(storage.deletePrivateObject).not.toHaveBeenCalled();
});

test("a failed delete of the old object does not fail the upload", async () => {
  await uploadAddon("plugin", withManifest(), NO_OVERRIDE);
  storage.deletePrivateObject.mockRejectedValueOnce(new Error("gone"));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  const result = await uploadAddon("plugin", withManifest({}, { "x.txt": strToU8("y") }), OVERRIDE);

  expect(result).toMatchObject({ ok: true });
  expect(warn).toHaveBeenCalled();
  warn.mockRestore();
});
