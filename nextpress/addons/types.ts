import type { AddonStatus, AddonType } from "NextPress/db/schema/addons";
import type { AddonManifest, CoreManifest } from "NextPress/addons/manifest";

export type { AddonType };

// Core registers through the same registries as an addon, under this key.
export const CORE_KEY = "core";

export type OwnerType = AddonType | "core";

// The owner key every registry stores: "plugin:blog", "theme:blog" or "core".
// The type is in it, so a plugin and a theme may share a name.
export function addonKey(type: AddonType, name: string): string {
  return `${type}:${name}`;
}

// One compiled addon folder, as read from disk. The type is the folder's root.
export interface DiskAddon {
  type: AddonType;
  // The compiled folder, absolute.
  dir: string;
  manifest: AddonManifest;
}

// A server build, imported on its first render. The key is the client bundle's URL,
// or the build's own path when it has none.
export interface ServerComponentEntry {
  key: string;
  // The versioned file URL to import.
  url: string;
}

// A file the browser may fetch: its URL and where it is on disk.
export interface AddonFile {
  url: string;
  diskPath: string;
  // A client bundle's URL with its v query, for a <script> tag.
  src?: string;
  // A client bundle's own stylesheet URL, when it has one.
  stylesheet?: string;
}

// What every registry receives: one addon, ready to register. Every manifest
// path is full: a browser file is its URL, a server file its absolute path.
export interface ActivatedAddon {
  key: string;
  name: string;
  type: OwnerType;
  // The compiled folder, absolute. For core, the nextpress folder.
  dir: string;
  manifest: CoreManifest;
  serverComponents?: ServerComponentEntry[];
  files?: AddonFile[];
}

// One addon on the plugins or themes screen: disk joined with its stored state.
export interface AddonListing {
  // manifest.name -- the identity, with the type.
  name: string;
  nameLabel: string;
  description?: string;
  version?: string;
  status: AddonStatus;
  // "disk": the folder is there. "missing": it is stored as installed, but its
  // folder is gone. "download": only uploaded zips exist.
  kind: "disk" | "missing" | "download";
  // The button beside the current ones: an uploaded version higher than the
  // current one, to unpack from its zip.
  offer?: { version: string };
  // Not stored yet: on disk, never activated.
  installed: boolean;
  addedDate?: Date;
}

export interface ThemeListing extends AddonListing {
  hasScreenshot: boolean;
}

export interface ActivationResult {
  ok: boolean;
  name: string;
  // Why it was refused, or what broke partway.
  error?: string;
  // What the admin sees on success, when the plain result is not enough.
  message?: string;
}

export interface AddonRegistry {
  // Everything that would make register() refuse: invalid declarations, and
  // keys another owner holds. Empty when the addon may register.
  findConflicts(addon: ActivatedAddon): string[];
  register(addon: ActivatedAddon): void;
  unregisterAddon(addonKey: string): void;
}
