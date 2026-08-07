import { db } from "NextPress/db/client";
import { deleteAddonRecords, listAddonStatuses, lockAddonStatuses } from "NextPress/db/queries/addons";
import {
  recordPluginDeleted,
  recordThemeDeleted,
  type RecordChange,
} from "NextPress/addons/addonChangeEvent";
import { errorText } from "NextPress/addons/errorText";
import type { ActivationResult, AddonRegistry, AddonType } from "NextPress/addons/types";
import { addonKey } from "NextPress/addons/types";
import { addonFolderExists, removeAddonFolder } from "NextPress/addons/managers/diskManager";
import { withAddonLock } from "NextPress/addons/managers/addonQueue";
import {
  DEFAULT_THEME,
  fail,
  registeredVersions,
  removeFromRegistries,
} from "NextPress/addons/managers/addonManager";
import { pluginRegistries, themeRegistries } from "NextPress/registries/nextpressRegistries";
import { deletePrivateObject } from "NextPress/media/storage";

// Delete: every record and zip of an addon name, and its folder. The addon's own
// tables and its records in shared tables stay, so a reinstall finds them again.

// The zips are not in the transaction. A failed one leaves an unused object, not
// a broken addon.
async function deleteZip(key: string): Promise<void> {
  try {
    await deletePrivateObject(key);
  } catch (error) {
    console.warn(`[nextpress] addons: could not delete the zip "${key}"`, error);
  }
}

// This pod's part of a delete: stop the addon if it runs, then remove its folder,
// shipped or uploaded. Each other pod runs it on the delete event.
export async function removeLocalAddon(
  type: AddonType,
  name: string,
  registries: AddonRegistry[]
): Promise<void> {
  const key = addonKey(type, name);
  if (registeredVersions.has(key)) removeFromRegistries(key, registries);
  await removeAddonFolder(type, name);
}

// The caller holds the lock. A delete that finds no records still removes the
// folder, so a second delete finishes what a failed folder removal left.
async function deleteLocked(
  type: AddonType,
  name: string,
  registries: AddonRegistry[],
  recordChange: RecordChange
): Promise<ActivationResult> {
  const statuses = await listAddonStatuses(name, type);
  if (statuses.length === 0 && !addonFolderExists(type, name)) {
    return fail(name, `"${name}" is not installed`);
  }

  // The status check is in the transaction: another pod may activate the addon
  // between a check outside it and the delete.
  const zipKeys = await db.transaction(async (tx) => {
    const locked = await lockAddonStatuses(name, type, tx);
    if (locked.includes("active")) return null;
    const keys = await deleteAddonRecords(name, type, tx);
    await recordChange(tx, name);
    return keys;
  });
  if (zipKeys === null) return fail(name, `"${name}" is active`);
  for (const key of zipKeys) await deleteZip(key);

  try {
    await removeLocalAddon(type, name, registries);
  } catch (error) {
    return fail(name, `Deleted "${name}", but its folder could not be removed: ${errorText(error)}`);
  }
  return { ok: true, name };
}

export function deletePlugin(name: string): Promise<ActivationResult> {
  return withAddonLock(() => deleteLocked("plugin", name, pluginRegistries(), recordPluginDeleted));
}

// The default theme stays: it is what a site falls back to.
export function deleteTheme(name: string): Promise<ActivationResult> {
  if (name === DEFAULT_THEME) {
    return Promise.resolve(fail(name, `"${name}" is the default theme`));
  }
  return withAddonLock(() => deleteLocked("theme", name, themeRegistries(), recordThemeDeleted));
}
