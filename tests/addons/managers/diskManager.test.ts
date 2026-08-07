import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "np-disk-"));
  vi.spyOn(process, "cwd").mockReturnValue(root);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

function shipFolder(rootName: "plugins" | "themes", folder: string, manifest: object): void {
  const dir = path.join(root, "nextpress", rootName, folder);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
}

const load = () => import("NextPress/addons/managers/diskManager");

test("a folder whose name and type match its manifest loads", async () => {
  shipFolder("plugins", "shop", { name: "shop", type: "plugin", version: "1.0.0" });
  const { readDiskAddon } = await load();

  expect(readDiskAddon("plugin", "shop")).toMatchObject({ type: "plugin" });
});

test("a folder whose name differs from its manifest name is skipped with a warning", async () => {
  shipFolder("plugins", "shop-copy", { name: "shop", type: "plugin", version: "1.0.0" });
  const { readDiskAddon, listDiskAddons } = await load();

  expect(readDiskAddon("plugin", "shop-copy")).toBeUndefined();
  expect(listDiskAddons("plugin")).toEqual([]);
  expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("shop-copy"));
});

test("a manifest type that differs from the root is skipped with a warning", async () => {
  shipFolder("plugins", "dark", { name: "dark", type: "theme", version: "1.0.0" });
  const { readDiskAddon } = await load();

  expect(readDiskAddon("plugin", "dark")).toBeUndefined();
  expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('not "plugin"'));
});

test("a skipped folder does not hide the others", async () => {
  shipFolder("themes", "light", { name: "light", type: "theme", version: "1.0.0" });
  shipFolder("themes", "wrong", { name: "other", type: "theme", version: "1.0.0" });
  const { listDiskAddons } = await load();

  expect(listDiskAddons("theme").map((disk) => disk.manifest.name)).toEqual(["light"]);
});
