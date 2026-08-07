import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { AddonType, DiskAddon } from "NextPress/addons/types";

// Every file and folder check the addon system makes.

// Addons live outside public/ on purpose. Everything under public/ is served
// verbatim at its matching URL -- no auth, no extension filter -- which would
// publish options.mjs, the *.server.mjs SSR builds and the whole src/ tree as
// readable text. Only the browser files a manifest names are exposed, through
// the files registry.
const ROOTS: Record<AddonType, string> = {
  plugin: path.resolve(process.cwd(), "nextpress/plugins"),
  theme: path.resolve(process.cwd(), "nextpress/themes"),
};

// Refuses anything resolving outside `dir`. The segments arrive from a manifest
// or a URL, so they are untrusted input, not a path to trust.
export function resolveWithinDir(dir: string, ...segments: string[]): string | undefined {
  const resolved = path.resolve(dir, ...segments);
  const relative = path.relative(dir, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return undefined;
  return resolved;
}

// Reads a file a manifest names, relative to baseDir. The path comes from a
// manifest, so one that leaves baseDir is refused.
export function readFileWithin(baseDir: string, file: string): string {
  const resolved = path.resolve(baseDir, file.trim());
  const relative = path.relative(baseDir, resolved);
  if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`"${file}" points outside its folder`);
  }
  return readFileSync(resolved, "utf8");
}

export function addonRoot(type: AddonType): string {
  return ROOTS[type];
}

// undefined when the name escapes the root. A shipped addon's folder is named
// after it.
export function addonDir(type: AddonType, name: string): string | undefined {
  return resolveWithinDir(addonRoot(type), name);
}

export function addonFolderExists(type: AddonType, name: string): boolean {
  const dir = addonDir(type, name);
  if (!dir) return false;

  try {
    return statSync(/*turbopackIgnore: true*/ dir).isDirectory();
  } catch {
    return false;
  }
}

// Whatever the folder holds, shipped or uploaded. A missing folder is not an error.
export async function removeAddonFolder(type: AddonType, name: string): Promise<void> {
  const dir = addonDir(type, name);
  if (dir) await rm(dir, { recursive: true, force: true });
}

export function isWithin(dir: string, file: string): boolean {
  return resolveWithinDir(dir, file) !== undefined;
}

export function fileExists(file: string): boolean {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

// The absolute path of a file inside dir. undefined when it leaves dir or is
// not a file.
export function fileWithin(dir: string, file: string): string | undefined {
  const resolved = resolveWithinDir(dir, file);
  return resolved && fileExists(resolved) ? resolved : undefined;
}

// An install unpacks beside the addon folder and renames the old one aside. Their
// names start with a dot, so the folder scan never reads them as addons.
export const STAGING_PREFIX = ".staging-";
export const OLD_PREFIX = ".old-";

export function listAddonFolders(type: AddonType): string[] {
  try {
    return readdirSync(/*turbopackIgnore: true*/ addonRoot(type), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

// A crash during an install can leave these behind. Nothing reads them, so boot
// deletes them.
export function removeLeftoverFolders(type: AddonType): void {
  const leftover = listDotFolders(type).filter(
    (name) => name.startsWith(STAGING_PREFIX) || name.startsWith(OLD_PREFIX)
  );
  for (const name of leftover) rmSync(path.join(/*turbopackIgnore: true*/ addonRoot(type), name), { recursive: true, force: true });
}

function listDotFolders(type: AddonType): string[] {
  try {
    return readdirSync(/*turbopackIgnore: true*/ addonRoot(type), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith("."))
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

const warnedFolders = new Set<string>();

function warnOnce(type: AddonType, name: string, reason: string): void {
  const key = `${type}:${name}:${reason}`;
  if (warnedFolders.has(key)) return;
  warnedFolders.add(key);
  console.warn(`[nextpress] addons: skipping ${type} folder "${name}" -- ${reason}`);
}

// The compiled root manifest of a shipped addon. undefined when it is missing,
// broken, or its name or type differs from the folder's name or root.
export function readDiskAddon(type: AddonType, name: string): DiskAddon | undefined {
  const dir = addonDir(type, name);
  if (!dir) return undefined;

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
  } catch {
    return undefined;
  }

  if (manifest?.name !== name) {
    warnOnce(type, name, `its manifest name is "${manifest?.name}"`);
    return undefined;
  }
  if (manifest.type !== type) {
    warnOnce(type, name, `its manifest type is "${manifest.type}", not "${type}"`);
    return undefined;
  }
  return { type, dir, manifest };
}

// A broken manifest is skipped, so it cannot hide the rest.
export function listDiskAddons(type: AddonType): DiskAddon[] {
  return listAddonFolders(type)
    .map((name) => readDiskAddon(type, name))
    .filter((disk): disk is DiskAddon => disk !== undefined);
}
