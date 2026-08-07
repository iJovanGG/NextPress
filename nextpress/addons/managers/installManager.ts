import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import path from "node:path";
import {
  findCurrentAddon,
  listUploadedAddons,
  type UploadedAddon,
} from "NextPress/db/queries/addons";
import type { ActivationResult, AddonType } from "NextPress/addons/types";
import {
  OLD_PREFIX,
  STAGING_PREFIX,
  addonDir,
  addonRoot,
  readDiskAddon,
} from "NextPress/addons/managers/diskManager";
import { unpackVerified, withVerifiedZip } from "NextPress/addons/zipInstall";
import { withAddonLock } from "NextPress/addons/managers/addonQueue";
import { highestVersion } from "NextPress/addons/managers/listingManager";
import { errorText } from "NextPress/addons/errorText";
import {
  activatePluginLocked,
  activateThemeLocked,
  deactivatePluginQuietly,
  deactivateThemeQuietly,
  fail,
} from "NextPress/addons/managers/addonManager";

// Install and update: an uploaded version is put on disk and started. An update
// swaps the folder and puts the old one back when the new one fails.

async function highestUploaded(type: AddonType, name: string): Promise<UploadedAddon | undefined> {
  const uploads = (await listUploadedAddons(type)).filter((upload) => upload.name === name);
  const highest = highestVersion(uploads.map((upload) => upload.version));
  return uploads.find((upload) => upload.version === highest);
}

// A folder of the zip's version, or why the unpacked zip is not the version stored.
function unpackedMatches(type: AddonType, name: string, uploaded: UploadedAddon): string | undefined {
  const disk = readDiskAddon(type, name);
  if (!disk) return `the zip has no manifest.json for ${type} "${name}"`;
  if (disk.manifest.version !== uploaded.version) {
    return `the zip holds version ${disk.manifest.version}, not ${uploaded.version}`;
  }
  return undefined;
}

// The plugin or theme side of an install. The caller holds the lock.
export interface Lifecycle {
  activateLocked: (name: string) => Promise<ActivationResult>;
  deactivateLocked: (name: string) => Promise<ActivationResult>;
  // Whether the addon runs now, so an update knows to stop it and start it again.
  isActive: (name: string) => Promise<boolean>;
}

// The pod that runs the action: it writes the database.
function ownerLifecycle(
  type: AddonType,
  activateLocked: Lifecycle["activateLocked"],
  deactivateLocked: Lifecycle["deactivateLocked"]
): Lifecycle {
  return {
    activateLocked,
    deactivateLocked,
    isActive: async (name) => (await findCurrentAddon(name, type))?.status === "active",
  };
}

function labelOnDisk(type: AddonType, uploaded: UploadedAddon): string {
  return readDiskAddon(type, uploaded.name)?.manifest.label ?? uploaded.name;
}

// Unpacks the zip straight into a folder that does not exist yet, then activates.
// A refusal leaves no folder behind.
async function installFresh(
  type: AddonType,
  uploaded: UploadedAddon,
  dir: string,
  lifecycle: Lifecycle
): Promise<ActivationResult> {
  const name = uploaded.name;

  try {
    await withVerifiedZip(uploaded, (zipPath) => unpackVerified(zipPath, dir));

    const mismatch = unpackedMatches(type, name, uploaded);
    if (mismatch) throw new Error(mismatch);

    const result = await lifecycle.activateLocked(name);
    if (!result.ok) throw new Error(result.error);
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    return fail(name, errorText(error));
  }

  return { ok: true, name, message: `Installed ${labelOnDisk(type, uploaded)} ${uploaded.version}` };
}

function restoreOutcome(wasActive: boolean, restored: ActivationResult | undefined): string {
  if (!wasActive) return "";
  if (restored?.ok) return "; the old version is active again";
  return `; the old version could not be activated again: ${restored?.error}`;
}

// Unpacks beside the old folder, then swaps the two. An error puts the old folder
// back and activates the old version again if it was active.
async function installOverFolder(
  type: AddonType,
  uploaded: UploadedAddon,
  dir: string,
  lifecycle: Lifecycle
): Promise<ActivationResult> {
  const name = uploaded.name;
  const suffix = randomBytes(4).toString("hex");
  const staging = path.join(addonRoot(type), `${STAGING_PREFIX}${name}-${suffix}`);
  const oldCopy = path.join(addonRoot(type), `${OLD_PREFIX}${name}-${suffix}`);
  const wasActive = await lifecycle.isActive(name);

  try {
    await withVerifiedZip(uploaded, (zipPath) => unpackVerified(zipPath, staging));
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    return fail(name, errorText(error));
  }

  let oldMoved = false;
  let newMoved = false;
  try {
    if (wasActive) {
      const deactivated = await lifecycle.deactivateLocked(name);
      if (!deactivated.ok) throw new Error(deactivated.error);
    }
    await rename(dir, oldCopy);
    oldMoved = true;
    await rename(staging, dir);
    newMoved = true;

    const mismatch = unpackedMatches(type, name, uploaded);
    if (mismatch) throw new Error(mismatch);

    const result = await lifecycle.activateLocked(name);
    if (!result.ok) throw new Error(result.error);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    if (newMoved) await rm(dir, { recursive: true, force: true });
    if (oldMoved) await rename(oldCopy, dir);

    const restored = wasActive ? await lifecycle.activateLocked(name) : undefined;
    return fail(name, errorText(error) + restoreOutcome(wasActive, restored));
  }

  await rm(oldCopy, { recursive: true, force: true });
  return { ok: true, name, message: `Updated ${labelOnDisk(type, uploaded)} to ${uploaded.version}` };
}

// Puts one uploaded version on disk and starts it.
export function installVersion(type: AddonType, uploaded: UploadedAddon, lifecycle: Lifecycle): Promise<ActivationResult> {
  const dir = addonDir(type, uploaded.name);
  if (!dir) return Promise.resolve(fail(uploaded.name, `"${uploaded.name}" is not a valid name`));

  return existsSync(dir)
    ? installOverFolder(type, uploaded, dir, lifecycle)
    : installFresh(type, uploaded, dir, lifecycle);
}

// Installs the highest uploaded version of a name. The caller holds the lock.
async function install(type: AddonType, name: string, lifecycle: Lifecycle): Promise<ActivationResult> {
  const uploaded = await highestUploaded(type, name);
  if (!uploaded) return fail(name, `no uploaded version of "${name}"`);

  return installVersion(type, uploaded, lifecycle);
}

export function installPlugin(name: string): Promise<ActivationResult> {
  return withAddonLock(() =>
    install("plugin", name, ownerLifecycle("plugin", activatePluginLocked, deactivatePluginQuietly))
  );
}

export function installTheme(name: string): Promise<ActivationResult> {
  return withAddonLock(() =>
    install("theme", name, ownerLifecycle("theme", activateThemeLocked, deactivateThemeQuietly))
  );
}
