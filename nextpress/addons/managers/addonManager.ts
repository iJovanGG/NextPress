import {
  deactivateAddon,
  findActiveTheme,
  findCurrentAddon,
  updateActiveManifestFields,
  upsertActiveAddon,
  type ManifestFields,
  type InstalledAddon,
} from "NextPress/db/queries/addons";
import { db, type DbExecutor } from "NextPress/db/client";
import {
  recordPluginChange,
  recordThemeChange,
  type RecordChange,
} from "NextPress/addons/addonChangeEvent";
import { errorText } from "NextPress/addons/errorText";
import { addPageTypeRoute, addTaxonomyRoute } from "NextPress/db/queries/routes";
import type {
  ActivatedAddon,
  ActivationResult,
  AddonRegistry,
  AddonType,
  DiskAddon,
} from "NextPress/addons/types";
import { addonKey } from "NextPress/addons/types";
import { prepareAddon } from "NextPress/addons/prepareAddon";
import { serverComponentEntries } from "NextPress/addons/serverComponentEntries";
import { forgetAddonFileTimes } from "NextPress/addon-runtime/addonModuleUrl";
import { readDiskAddon } from "NextPress/addons/managers/diskManager";
import { migrateAddon } from "NextPress/addons/managers/migrationManager";
import { withAddonLock } from "NextPress/addons/managers/addonQueue";
import {
  nextpressRegistries,
  pluginRegistries,
  themeRegistries,
} from "NextPress/registries/nextpressRegistries";
import { taxonomyLabel } from "NextPress/taxonomies/taxonomyRegistry";
import type { AffectedTargetTypes } from "NextPress/routing/targetTypeRegistry";
import { purgeAllMenus, purgeMenus } from "NextPress/menus/menuCache";
import { clearSessionCache } from "NextPress/authentication/sessionCache";

// The addon lifecycle: activation, deactivation and reload. A theme adds the
// rule that one is active at a time.

// The theme activated when none is: a site never runs without one.
export const DEFAULT_THEME = "nextpress-2026";

export function fail(name: string, error: string): ActivationResult {
  return { ok: false, name, error };
}

export function manifestFieldsOf(disk: DiskAddon): ManifestFields {
  return {
    nameLabel: disk.manifest.label,
    description: disk.manifest.description,
    version: disk.manifest.version,
  };
}

export function installedOnDisk(installed: InstalledAddon): DiskAddon | undefined {
  return readDiskAddon(installed.type, installed.name);
}

function targetTypesOwnedBy(key: string): AffectedTargetTypes {
  return {
    pageTypes: nextpressRegistries.pageTypes.ownedBy(key).pageTypes.map((type) => type.name),
    taxonomies: nextpressRegistries.taxonomies.ownedBy(key),
  };
}

// Once per change, after the registries: a target type's status can turn a
// menu link live or dead, and a cached session would keep a removed role's
// capabilities.
function afterChange(affected: AffectedTargetTypes): void {
  if (nextpressRegistries.targetTypes.sync(affected)) purgeAllMenus();
  clearSessionCache();
}

// The version of each addon registered on this pod, by addon key. On globalThis
// like the registries it describes.
declare global {
  var __NEXTPRESS_REGISTERED_ADDONS__: Map<string, string> | undefined;
}

export const registeredVersions = (globalThis.__NEXTPRESS_REGISTERED_ADDONS__ ??= new Map());

function markRegistered(disk: DiskAddon): void {
  registeredVersions.set(addonKey(disk.type, disk.manifest.name), disk.manifest.version ?? "");
}

// `registries` is the list for the addon's type: pluginRegistries() or
// themeRegistries(). The caller knows which, so nothing here branches on it.
export function removeFromRegistries(key: string, registries: AddonRegistry[]): void {
  // Read first: the registries forget what the addon declared.
  const affected = targetTypesOwnedBy(key);
  for (const registry of registries) registry.unregisterAddon(key);
  registeredVersions.delete(key);
  afterChange(affected);
}

// Every URL of a type hangs off its root route, so a type is not usable until
// the root exists. Returns the menus a moved route touches.
async function addRoutes(addon: ActivatedAddon, executor?: DbExecutor): Promise<string[]> {
  const menuNames: string[] = [];
  for (const pageType of addon.manifest.pageTypes ?? []) {
    if (pageType.slug) {
      const label = pageType.pluralLabel ?? pageType.label ?? null;
      const touched = await addPageTypeRoute(pageType.slug, pageType.name, label, executor);
      menuNames.push(...touched);
    }
  }
  for (const taxonomy of addon.manifest.taxonomies ?? []) {
    const label = taxonomyLabel(taxonomy);
    const touched = await addTaxonomyRoute(taxonomy.slug, taxonomy.name, label, executor);
    menuNames.push(...touched);
  }
  return menuNames;
}

interface Registered {
  // Why it was refused; then nothing stays registered.
  error?: string;
  // The menus the route writes touched, for the caller to purge after its commit.
  menuNames: string[];
}

// Conflicts, then migrations (activation only), then registries, then routes.
// With an `executor`, the migrations and routes join the caller's transaction.
async function addToRegistries(
  disk: DiskAddon,
  registries: AddonRegistry[],
  options: { migrate: boolean; executor?: DbExecutor }
): Promise<Registered> {
  // An install may have replaced the files, and the server component URLs are versioned below.
  forgetAddonFileTimes();
  const { addon, problems } = prepareAddon(disk);

  const conflicts = [
    ...problems,
    ...registries.flatMap((registry) => registry.findConflicts(addon)),
  ];
  if (conflicts.length > 0) return { error: conflicts.join("; "), menuNames: [] };

  if (options.migrate && addon.manifest.migrations) {
    const result = await migrateAddon(
      disk.type,
      addon.name,
      disk.dir,
      addon.manifest.migrations,
      options.executor
    );
    if (result.status === "failed") {
      return { error: `migrations failed: ${result.detail}`, menuNames: [] };
    }
  }

  addon.serverComponents = serverComponentEntries(addon);

  try {
    for (const registry of registries) registry.register(addon);
    return { menuNames: await addRoutes(addon, options.executor) };
  } catch (error) {
    removeFromRegistries(addon.key, registries);
    return { error: errorText(error), menuNames: [] };
  }
}

// Registers an addon that is already migrated and stored. Returns why it was
// refused, or undefined.
export async function registerFromDisk(
  disk: DiskAddon,
  registries: AddonRegistry[]
): Promise<string | undefined> {
  const registered = await addToRegistries(disk, registries, { migrate: false });
  if (registered.error) return registered.error;

  afterChange(targetTypesOwnedBy(addonKey(disk.type, disk.manifest.name)));
  markRegistered(disk);
  return undefined;
}

// Thrown inside the activation transaction to roll it back with the reason.
class ActivationRefused extends Error {}

// The migrations, the root routes, the addon record and the event commit together,
// or none does. The caller holds the lock.
export async function activateFromDisk(
  disk: DiskAddon,
  registries: AddonRegistry[],
  recordChange: RecordChange
): Promise<ActivationResult> {
  const name = disk.manifest.name;
  const key = addonKey(disk.type, name);
  let menuNames: string[] = [];

  try {
    await db.transaction(async (tx) => {
      const registered = await addToRegistries(disk, registries, { migrate: true, executor: tx });
      if (registered.error) throw new ActivationRefused(registered.error);

      menuNames = registered.menuNames;
      await upsertActiveAddon(name, disk.type, manifestFieldsOf(disk), tx);
      await recordChange(tx, name);
    });
  } catch (error) {
    if (!(error instanceof ActivationRefused)) removeFromRegistries(key, registries);
    return fail(name, errorText(error));
  }

  purgeMenus(menuNames);
  afterChange(targetTypesOwnedBy(key));
  markRegistered(disk);
  return { ok: true, name };
}

export async function activatePluginLocked(name: string): Promise<ActivationResult> {
  const disk = readDiskAddon("plugin", name);
  if (!disk) return fail(name, `no plugin named "${name}" on disk`);

  const current = await findCurrentAddon(name, "plugin", disk.manifest.version);
  if (current?.status === "active") return { ok: true, name };
  return activateFromDisk(disk, pluginRegistries(), recordPluginChange);
}

export function activatePlugin(name: string): Promise<ActivationResult> {
  return withAddonLock(() => activatePluginLocked(name));
}

// Data survives: dropping tables is uninstall's job. `store` writes the
// deactivation after the registries are cleared.
async function stopPlugin(name: string, store: () => Promise<void>): Promise<ActivationResult> {
  if (!(await findCurrentAddon(name, "plugin"))) return fail(name, `"${name}" is not installed`);

  removeFromRegistries(addonKey("plugin", name), pluginRegistries());
  try {
    await store();
  } catch (error) {
    return fail(name, errorText(error));
  }
  return { ok: true, name };
}

// Without an event: an update records one event for the whole swap.
export function deactivatePluginQuietly(name: string): Promise<ActivationResult> {
  return stopPlugin(name, () => deactivateAddon(name, "plugin"));
}

function deactivatePluginLocked(name: string): Promise<ActivationResult> {
  return stopPlugin(name, () =>
    db.transaction(async (tx) => {
      await deactivateAddon(name, "plugin", tx);
      await recordPluginChange(tx, name);
    })
  );
}

export function deactivatePlugin(name: string): Promise<ActivationResult> {
  return withAddonLock(() => deactivatePluginLocked(name));
}

async function deactivateTheme(name: string): Promise<void> {
  removeFromRegistries(addonKey("theme", name), themeRegistries());
  await deactivateAddon(name, "theme");
}

// Without an event: the theme activated next records it.
export async function deactivateThemeQuietly(name: string): Promise<ActivationResult> {
  try {
    await deactivateTheme(name);
  } catch (error) {
    return fail(name, errorText(error));
  }
  return { ok: true, name };
}

// Switches the site to this theme. The old one goes first, so its contributions
// do not collide with the new one's, and comes back when the new one fails.
export async function activateThemeLocked(name: string): Promise<ActivationResult> {
  const disk = readDiskAddon("theme", name);
  if (!disk) return fail(name, `no theme named "${name}" on disk`);

  const current = await findCurrentAddon(name, "theme", disk.manifest.version);
  if (current?.status === "active") return { ok: true, name };

  const previous = await findActiveTheme();
  if (previous) await deactivateTheme(previous.name);

  const result = await activateFromDisk(disk, themeRegistries(), recordThemeChange);
  if (result.ok || !previous) return result;

  const restored = await restorePreviousTheme(previous);
  if (restored.ok) return result;
  return fail(name, `${result.error}; "${previous.name}" could not be activated again: ${restored.error}`);
}

function restorePreviousTheme(previous: InstalledAddon): Promise<ActivationResult> {
  const disk = installedOnDisk(previous);
  if (!disk) return Promise.resolve(fail(previous.name, `"${previous.name}" is not on disk`));
  return activateFromDisk(disk, themeRegistries(), recordThemeChange);
}

export function activateTheme(name: string): Promise<ActivationResult> {
  return withAddonLock(() => activateThemeLocked(name));
}

// Re-reads an active addon's manifest and registers it again, picking up edits
// made since. Dropped first, so removed contributions do not linger.
async function reload(
  name: string,
  type: AddonType,
  registries: AddonRegistry[]
): Promise<ActivationResult> {
  const installed = await findCurrentAddon(name, type);
  if (!installed) return fail(name, `"${name}" is not installed`);
  if (installed.status !== "active") return fail(name, `"${name}" is not active`);

  const disk = installedOnDisk(installed);
  if (!disk) return fail(name, `"${name}" is not on disk`);

  removeFromRegistries(addonKey(type, name), registries);

  const error = await registerFromDisk(disk, registries);
  if (error) return fail(name, error);

  // The listing shows these cached copies when the folder goes missing.
  await updateActiveManifestFields(name, type, manifestFieldsOf(disk));
  return { ok: true, name };
}

export function reloadPlugin(name: string): Promise<ActivationResult> {
  return withAddonLock(() => reload(name, "plugin", pluginRegistries()));
}

export function reloadTheme(name: string): Promise<ActivationResult> {
  return withAddonLock(() => reload(name, "theme", themeRegistries()));
}
