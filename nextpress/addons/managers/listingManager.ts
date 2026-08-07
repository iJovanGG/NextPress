import semver from "semver";
import {
  listInstalledAddons,
  listUploadedAddons,
  type InstalledAddon,
  type UploadedAddon,
} from "NextPress/db/queries/addons";
import type { AddonListing, AddonType, DiskAddon, ThemeListing } from "NextPress/addons/types";
import { fileWithin, listDiskAddons, readDiskAddon } from "NextPress/addons/managers/diskManager";

// The plugins and themes screens: one listing per addon name, from disk, the
// shipped records and the uploaded versions.

// A version that is not valid semver is ignored.
export function highestVersion(versions: (string | undefined)[]): string | undefined {
  const valid = versions.filter((version): version is string => semver.valid(version) !== null);
  return valid.sort(semver.rcompare)[0];
}

// The highest uploaded version, when it is neither on disk nor active.
function offerOf(
  uploads: UploadedAddon[],
  highest: string | undefined,
  diskVersion: string | undefined,
  activeVersion: string | undefined
): AddonListing["offer"] {
  const offered = uploads.find((upload) => upload.version === highest);
  if (!offered || highest === diskVersion || highest === activeVersion) return undefined;
  return { version: offered.version };
}

function kindOf(disk: DiskAddon | undefined, stored: unknown): AddonListing["kind"] {
  if (disk) return "disk";
  if (stored) return "missing";
  return "download";
}

function activeShipped(shipped: InstalledAddon | undefined): InstalledAddon | undefined {
  return shipped?.status === "active" ? shipped : undefined;
}

// What one name shows: the shipped record and the uploaded versions grouped into
// one card. The current version is the active one, else the highest.
function listingOf(
  name: string,
  disk: DiskAddon | undefined,
  shippedRecord: InstalledAddon | undefined,
  uploads: UploadedAddon[]
): AddonListing {
  const activeUpload = uploads.find((upload) => upload.status === "active");
  // An active uploaded version replaced the shipped folder: the shipped record is stale.
  const shipped = activeUpload ? undefined : shippedRecord;
  const active = activeUpload ?? activeShipped(shipped);

  const diskVersion = disk?.manifest.version;
  const highest = highestVersion([
    diskVersion,
    shipped?.version ?? undefined,
    ...uploads.map((upload) => upload.version),
  ]);
  const current = active ? (active.version ?? diskVersion) : highest;

  // The text comes from the folder when it holds the shown version, else from a record.
  const shownDisk = current === diskVersion ? disk : undefined;
  const shownUpload = shownDisk ? undefined : uploads.find((upload) => upload.version === current);
  const stored = shipped ?? activeUpload;

  return {
    name,
    nameLabel: shownDisk?.manifest.label ?? shownUpload?.nameLabel ?? stored?.nameLabel ?? name,
    description:
      shownDisk?.manifest.description ?? shownUpload?.description ?? stored?.description ?? undefined,
    version: current,
    status: active ? "active" : "inactive",
    kind: kindOf(disk, stored),
    offer: offerOf(uploads, highest, diskVersion, active?.version ?? undefined),
    installed: stored !== undefined,
    addedDate: stored?.addedDate,
  };
}

function groupByName<T extends { name: string }>(entries: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const group = groups.get(entry.name);
    if (group) group.push(entry);
    else groups.set(entry.name, [entry]);
  }
  return groups;
}

// Disk, the shipped records and the uploaded versions of one type, one listing per name.
async function listAddons(type: AddonType, disk: DiskAddon[]): Promise<AddonListing[]> {
  const diskByName = new Map(disk.map((entry) => [entry.manifest.name, entry]));
  const shippedByName = new Map(
    (await listInstalledAddons(type)).map((installed) => [installed.name, installed])
  );
  const uploadedByName = groupByName(await listUploadedAddons(type));

  const names = new Set([...diskByName.keys(), ...shippedByName.keys(), ...uploadedByName.keys()]);
  return [...names]
    .sort((a, b) => a.localeCompare(b))
    .map((name) =>
      listingOf(name, diskByName.get(name), shippedByName.get(name), uploadedByName.get(name) ?? [])
    );
}

export function listPlugins(): Promise<AddonListing[]> {
  return listAddons("plugin", listDiskAddons("plugin"));
}

// Themes on disk only: an addon whose folder is gone is not listed.
export async function listThemes(): Promise<ThemeListing[]> {
  const disk = listDiskAddons("theme");
  const screenshots = new Set(
    disk.filter((entry) => typeof entry.manifest.screenshot === "string").map((entry) => entry.manifest.name)
  );

  return (await listAddons("theme", disk))
    .filter((listing) => listing.kind !== "missing")
    .map((listing) => ({ ...listing, hasScreenshot: screenshots.has(listing.name) }));
}

// The screenshot of a theme on disk, active or not, for the themes screen.
export function themeScreenshotFile(name: string): string | undefined {
  const theme = readDiskAddon("theme", name);
  const declared = theme?.manifest.screenshot;
  return theme && typeof declared === "string" ? fileWithin(theme.dir, declared) : undefined;
}
