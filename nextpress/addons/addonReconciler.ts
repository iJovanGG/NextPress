import { findAddon, listActiveUploadedAddons, listAddonNames } from "NextPress/db/queries/addons";
import type { ActivationResult, AddonRegistry, AddonType } from "NextPress/addons/types";
import { addonKey } from "NextPress/addons/types";
import type { AddonChangedPayload } from "NextPress/addons/addonChangeEvent";
import { errorText } from "NextPress/addons/errorText";
import { readDiskAddon } from "NextPress/addons/managers/diskManager";
import { withAddonLock } from "NextPress/addons/managers/addonQueue";
import { installVersion, type Lifecycle } from "NextPress/addons/managers/installManager";
import { removeLocalAddon } from "NextPress/addons/managers/deleteManager";
import {
  fail,
  registerFromDisk,
  registeredVersions,
  removeFromRegistries,
} from "NextPress/addons/managers/addonManager";
import {
  nextpressRegistries,
  pluginRegistries,
  themeRegistries,
} from "NextPress/registries/nextpressRegistries";

// The receiving side of the pluginChanged, themeChanged, pluginDeleted and
// themeDeleted channels: an event queues the addon, and a worker makes this pod
// match the database. Nothing here throws into the outbox; a failed addon stays
// queued and is tried again.

const RETRY_MS = 10_000;

interface QueuedAddon {
  name: string;
  // A reconcile, or the local part of a delete.
  step: (name: string) => Promise<void>;
}

interface WorkerState {
  // By addon key.
  queue: Map<string, QueuedAddon>;
  // The last error text per addon, so a repeating error is logged once.
  failures: Map<string, string>;
  running: Promise<void> | undefined;
  rerun: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
}

// On globalThis: the outbox and the actions run in different module graphs.
declare global {
  var __NEXTPRESS_ADDON_WORKER__: WorkerState | undefined;
}

const state = (globalThis.__NEXTPRESS_ADDON_WORKER__ ??= {
  queue: new Map(),
  failures: new Map(),
  running: undefined,
  rerun: false,
  timer: undefined,
});

// A pod that did not run the action: the database is already written and the
// migrations ran, so it only puts the files and the registrations in line.
async function registerLocked(type: AddonType, name: string, registries: AddonRegistry[]): Promise<ActivationResult> {
  const disk = readDiskAddon(type, name);
  if (!disk) return fail(name, `no ${type} named "${name}" on disk`);

  const error = await registerFromDisk(disk, registries);
  if (error) return fail(name, error);
  return { ok: true, name };
}

function registerPluginLocked(name: string): Promise<ActivationResult> {
  return registerLocked("plugin", name, pluginRegistries());
}

function unregisterLocked(type: AddonType, name: string, registries: AddonRegistry[]): ActivationResult {
  removeFromRegistries(addonKey(type, name), registries);
  return { ok: true, name };
}

// One theme runs at a time: the one registered now goes first, and comes back
// when the new one cannot register.
async function registerThemeLocked(name: string): Promise<ActivationResult> {
  const previous = nextpressRegistries.theme.active()?.name;
  if (previous && previous !== name) unregisterLocked("theme", previous, themeRegistries());

  const result = await registerLocked("theme", name, themeRegistries());
  if (!result.ok && previous && previous !== name) await registerLocked("theme", previous, themeRegistries());
  return result;
}

// A pod that did not run the action: it only registers and unregisters.
function otherPodLifecycle(
  type: AddonType,
  activateLocked: Lifecycle["activateLocked"],
  registries: () => AddonRegistry[]
): Lifecycle {
  return {
    activateLocked,
    deactivateLocked: async (name) => unregisterLocked(type, name, registries()),
    isActive: async (name) => registeredVersions.has(addonKey(type, name)),
  };
}

const pluginOnOtherPod = otherPodLifecycle("plugin", registerPluginLocked, pluginRegistries);
const themeOnOtherPod = otherPodLifecycle("theme", registerThemeLocked, themeRegistries);

async function reconcile(type: AddonType, name: string, lifecycle: Lifecycle): Promise<void> {
  const activeUploads = await listActiveUploadedAddons(type);
  const uploadedActive = activeUploads.find((upload) => upload.name === name);
  const shipped = await findAddon(name, type);
  const shippedActive = shipped?.status === "active" ? shipped : undefined;
  const registeredVersion = registeredVersions.get(addonKey(type, name));

  if (!uploadedActive && !shippedActive) {
    if (registeredVersion !== undefined) await lifecycle.deactivateLocked(name);
    return;
  }

  // A version that is not stored is registered as an empty string.
  const wanted = uploadedActive?.version ?? shippedActive?.version ?? "";
  if (registeredVersion !== undefined && registeredVersion === wanted) return;

  const onDisk = readDiskAddon(type, name)?.manifest.version;
  if (uploadedActive && onDisk !== uploadedActive.version) {
    const installed = await installVersion(type, uploadedActive, lifecycle);
    if (!installed.ok) throw new Error(installed.error);
    return;
  }

  // The folder is right; what runs is not. Stopped first, so it can start again.
  if (registeredVersion !== undefined) await lifecycle.deactivateLocked(name);
  const started = await lifecycle.activateLocked(name);
  if (!started.ok) throw new Error(started.error);
}

// Makes this pod match the database for one plugin: the active version on disk
// and registered, or nothing registered. Throws when it cannot.
export function reconcilePlugin(name: string): Promise<void> {
  return withAddonLock(() => reconcile("plugin", name, pluginOnOtherPod));
}

// The same for one theme.
export function reconcileTheme(name: string): Promise<void> {
  return withAddonLock(() => reconcile("theme", name, themeOnOtherPod));
}

async function reconcileOne(key: string, entry: QueuedAddon): Promise<void> {
  // Taken out first: an event that arrives mid-reconcile queues it again.
  state.queue.delete(key);

  try {
    await entry.step(entry.name);
  } catch (error) {
    state.queue.set(key, entry);
    const text = errorText(error);
    if (state.failures.get(key) !== text) {
      console.error(`[nextpress] addons: "${entry.name}" does not match the database -- ${text}`);
      state.failures.set(key, text);
    }
    return;
  }

  if (state.failures.delete(key)) console.log(`[nextpress] addons: "${entry.name}" matches the database again`);
}

async function runPasses(): Promise<void> {
  do {
    state.rerun = false;
    for (const [key, entry] of [...state.queue.entries()]) await reconcileOne(key, entry);
  } while (state.rerun);

  state.running = undefined;
  if (state.queue.size > 0) {
    state.timer = setTimeout(startWorker, RETRY_MS);
    state.timer.unref();
  }
}

function startWorker(): Promise<void> {
  if (state.timer) clearTimeout(state.timer);
  state.timer = undefined;

  if (state.running) {
    state.rerun = true;
    return state.running;
  }
  state.running = runPasses();
  return state.running;
}

// Resolves when the queue has had a pass; for tests and shutdown.
export function settleAddonQueue(): Promise<void> {
  return state.running ?? Promise.resolve();
}

export function queuedAddons(): string[] {
  return [...state.queue.keys()];
}

export function queuePlugin(name: string): void {
  state.queue.set(addonKey("plugin", name), { name, step: reconcilePlugin });
  void startWorker();
}

export function queueTheme(name: string): void {
  state.queue.set(addonKey("theme", name), { name, step: reconcileTheme });
  void startWorker();
}

function isPayload(payload: unknown): payload is AddonChangedPayload {
  return typeof (payload as Partial<AddonChangedPayload> | null)?.name === "string";
}

function warnNotAnAddon(payload: unknown): void {
  console.warn(`[nextpress] addon change payload was not an addon: ${JSON.stringify(payload)}`);
}

export function applyPluginChangedPayload(payload: unknown): void {
  if (!isPayload(payload)) {
    warnNotAnAddon(payload);
    return;
  }
  queuePlugin(payload.name);
}

export function applyThemeChangedPayload(payload: unknown): void {
  if (!isPayload(payload)) {
    warnNotAnAddon(payload);
    return;
  }
  queueTheme(payload.name);
}

// Never reads the database: the addon is gone from it, and "no record" is not a
// reason to remove a folder.
function queueDelete(type: AddonType, name: string, registries: () => AddonRegistry[]): void {
  const removeHere = (addonName: string) =>
    withAddonLock(() => removeLocalAddon(type, addonName, registries()));

  state.queue.set(addonKey(type, name), { name, step: removeHere });
  void startWorker();
}

export function applyPluginDeletedPayload(payload: unknown): void {
  if (!isPayload(payload)) {
    warnNotAnAddon(payload);
    return;
  }
  queueDelete("plugin", payload.name, pluginRegistries);
}

export function applyThemeDeletedPayload(payload: unknown): void {
  if (!isPayload(payload)) {
    warnNotAnAddon(payload);
    return;
  }
  queueDelete("theme", payload.name, themeRegistries);
}

export async function resyncPlugins(): Promise<void> {
  for (const name of await listAddonNames("plugin")) queuePlugin(name);
}

export async function resyncThemes(): Promise<void> {
  for (const name of await listAddonNames("theme")) queueTheme(name);
}
