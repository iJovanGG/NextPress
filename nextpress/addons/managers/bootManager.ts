import {
  deactivateAddon,
  listActiveAddons,
  listActiveUploadedAddons,
  listInstalledAddons,
  updateShippedManifestFields,
  type InstalledAddon,
} from "NextPress/db/queries/addons";
import type { AddonRegistry, AddonType } from "NextPress/addons/types";
import { addonKey } from "NextPress/addons/types";
import { recordThemeChange } from "NextPress/addons/addonChangeEvent";
import { errorText } from "NextPress/addons/errorText";
import { queuePlugin, queueTheme } from "NextPress/addons/addonReconciler";
import { readDiskAddon, removeLeftoverFolders } from "NextPress/addons/managers/diskManager";
import { withAddonLock } from "NextPress/addons/managers/addonQueue";
import { installVersion, type Lifecycle } from "NextPress/addons/managers/installManager";
import {
  DEFAULT_THEME,
  activateFromDisk,
  installedOnDisk,
  manifestFieldsOf,
  registerFromDisk,
} from "NextPress/addons/managers/addonManager";
import {
  nextpressRegistries,
  pluginRegistries,
  themeRegistries,
} from "NextPress/registries/nextpressRegistries";

// The boot load: active uploaded versions go on disk, shipped records follow
// their folders, and every active addon is registered.

// A new image can ship a new version: the record follows the folder, active or
// not. A failure, such as an uploaded record that holds this version, must not
// stop the boot.
async function followDiskVersions(type: AddonType, uploadedActive: Set<string>): Promise<void> {
  for (const installed of await listInstalledAddons(type)) {
    // The folder holds the uploaded version then, not what the image shipped.
    if (uploadedActive.has(addonKey(type, installed.name))) continue;

    const disk = installedOnDisk(installed);
    if (!disk || disk.manifest.version === installed.version) continue;

    try {
      await updateShippedManifestFields(installed.name, type, manifestFieldsOf(disk));
    } catch (error) {
      console.warn(`[nextpress] addons: could not store the new version of "${installed.name}" -- ${errorText(error)}`);
    }
  }
}

// At boot nothing is registered yet, and the loop after it registers: this only
// puts the files in place.
const bootLifecycle: Lifecycle = {
  activateLocked: async (name) => ({ ok: true, name }),
  deactivateLocked: async (name) => ({ ok: true, name }),
  isActive: async () => false,
};

// An active uploaded version always runs, also over a folder the image ships, so
// every pod runs the same version. Returns the keys that could not be put on disk.
async function installActiveUploads(
  type: AddonType,
  queueRetry: (name: string) => void
): Promise<Set<string>> {
  const failed = new Set<string>();

  for (const uploaded of await listActiveUploadedAddons(type)) {
    if (readDiskAddon(type, uploaded.name)?.manifest.version === uploaded.version) continue;

    const result = await withAddonLock(() => installVersion(type, uploaded, bootLifecycle));
    if (result.ok) continue;

    console.warn(`[nextpress] addons: "${uploaded.name}" not installed -- ${result.error}`);
    failed.add(addonKey(type, uploaded.name));
    queueRetry(uploaded.name);
  }

  return failed;
}

async function activeUploadKeys(type: AddonType): Promise<Set<string>> {
  const active = await listActiveUploadedAddons(type);
  return new Set(active.map((upload) => addonKey(type, upload.name)));
}

// One active addon at boot. Returns whether it loaded.
async function loadInstalled(installed: InstalledAddon, registries: AddonRegistry[]): Promise<boolean> {
  const disk = installedOnDisk(installed);
  if (!disk) {
    console.warn(`[nextpress] addons: "${installed.name}" is active but its folder is gone`);
    return false;
  }

  const error = await registerFromDisk(disk, registries);
  if (error) {
    console.warn(`[nextpress] addons: "${installed.name}" not loaded -- ${error}`);
    return false;
  }
  return true;
}

// A site never runs without a theme. Active themes that did not load become
// inactive, and the default theme takes their place.
async function ensureActiveTheme(failed: InstalledAddon[]): Promise<void> {
  if (nextpressRegistries.theme.active()) return;

  for (const theme of failed) await deactivateAddon(theme.name, "theme");

  const disk = readDiskAddon("theme", DEFAULT_THEME);
  if (!disk) {
    console.warn(`[nextpress] themes: no theme is active and "${DEFAULT_THEME}" is not on disk`);
    return;
  }

  console.warn(`[nextpress] themes: no theme is active -- activating "${DEFAULT_THEME}"`);
  const result = await activateFromDisk(disk, themeRegistries(), recordThemeChange);
  if (!result.ok) {
    console.warn(`[nextpress] themes: "${DEFAULT_THEME}" not activated -- ${result.error}`);
  }
}

// Plugins before themes, so a theme's header can use what they register. Core
// is registered before this, by registerCore.
async function load(): Promise<void> {
  removeLeftoverFolders("plugin");
  removeLeftoverFolders("theme");

  const pluginsNotInstalled = await installActiveUploads("plugin", queuePlugin);
  const themesNotInstalled = await installActiveUploads("theme", queueTheme);
  const notInstalled = new Set([...pluginsNotInstalled, ...themesNotInstalled]);

  const activePluginUploads = await activeUploadKeys("plugin");
  await followDiskVersions("plugin", activePluginUploads);
  const activeThemeUploads = await activeUploadKeys("theme");
  await followDiskVersions("theme", activeThemeUploads);

  const active = await listActiveAddons();
  const skipped = (entry: InstalledAddon) => notInstalled.has(addonKey(entry.type, entry.name));

  for (const plugin of active.filter((entry) => entry.type === "plugin" && !skipped(entry))) {
    await loadInstalled(plugin, pluginRegistries());
  }

  const failedThemes: InstalledAddon[] = [];
  for (const theme of active.filter((entry) => entry.type === "theme")) {
    if (skipped(theme)) {
      failedThemes.push(theme);
      continue;
    }
    const loadedTheme = await loadInstalled(theme, themeRegistries());
    if (!loadedTheme) failedThemes.push(theme);
  }

  await withAddonLock(() => ensureActiveTheme(failedThemes));
}

let loaded: Promise<void> | undefined;

// Called once per process from instrumentation.ts. Every caller awaits the
// same load.
export function init(): Promise<void> {
  loaded ??= load();
  return loaded;
}
