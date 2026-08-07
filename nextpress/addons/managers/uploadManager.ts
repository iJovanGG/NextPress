import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  findUploadedAddon,
  insertUploadedAddon,
  updateUploadedAddon,
  type UploadedAddon,
} from "NextPress/db/queries/addons";
import type { AddonType } from "NextPress/addons/types";
import { readDiskAddon } from "NextPress/addons/managers/diskManager";
import { ZipLimitError, readZip, type ZipEntry } from "NextPress/addons/zipReader";
import { deletePrivateObject, putPrivateObject } from "NextPress/media/storage";

// Takes a zip already on local disk, checks it, stores it in the addon bucket,
// and records it. Everything that decides whether an upload is good is here.

export const MAX_ZIP_BYTES = 20 * 1024 * 1024;
export const zipTooLargeMessage = `The zip is larger than ${megabytes(MAX_ZIP_BYTES)} MB`;
export const MAX_ENTRIES = 5000;
export const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;

function megabytes(bytes: number): number {
  return bytes / (1024 * 1024);
}

const NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

export type UploadResult =
  | { ok: true; addon: UploadedAddon }
  | { ok: false; error: string };

function reject(error: string): UploadResult {
  return { ok: false, error };
}

function isAbsolute(entryPath: string): boolean {
  return /^([/\\]|[A-Za-z]:)/.test(entryPath);
}

function hasParentSegment(entryPath: string): boolean {
  return entryPath.split(/[/\\]/).includes("..");
}

// The reason the entries are not safe to keep, or undefined.
export function unsafeEntryReason(entries: ZipEntry[]): string | undefined {
  let total = 0;

  for (const entry of entries) {
    if (isAbsolute(entry.path)) return `"${entry.path}" is an absolute path`;
    if (hasParentSegment(entry.path)) return `"${entry.path}" has a ".." segment`;
    if (entry.isSymlink) return `"${entry.path}" is a symlink`;
    total += entry.uncompressedSize;
  }

  if (total > MAX_UNCOMPRESSED_BYTES) return `The zip is larger than ${megabytes(MAX_UNCOMPRESSED_BYTES)} MB when unpacked`;
  return undefined;
}

interface ParsedManifest {
  name: string;
  version: string;
  label: string;
  description?: string;
}

// The manifest of the zip, or why it is refused. `type` is the page the upload came from.
function parseManifest(text: string, type: AddonType): ParsedManifest | string {
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    return "manifest.json is not valid JSON";
  }

  if (typeof manifest?.name !== "string" || !NAME_PATTERN.test(manifest.name)) {
    return "The manifest name must use a-z, 0-9 and -, start with a letter or digit, and have at most 64 characters";
  }
  if (typeof manifest.version !== "string" || !SEMVER_PATTERN.test(manifest.version)) {
    return "The manifest version must be semver, like 1.2.3 or 1.2.3-beta";
  }
  if (manifest.type !== type) {
    return `The manifest type must be "${type}" on this page`;
  }

  return {
    name: manifest.name,
    version: manifest.version,
    label: typeof manifest.label === "string" && manifest.label !== "" ? manifest.label : manifest.name,
    description: typeof manifest.description === "string" ? manifest.description : undefined,
  };
}

export function sha256Of(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(filePath)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });
}

function objectKey(type: AddonType, name: string, version: string, sha: string): string {
  return `addons/${type}/${name}/${version}/${sha}.zip`;
}

async function readManifestText(zipFilePath: string): Promise<{ text: string } | { error: string }> {
  try {
    const { entries, manifestText } = await readZip(zipFilePath, MAX_ENTRIES);

    const unsafe = unsafeEntryReason(entries);
    if (unsafe) return { error: unsafe };

    if (manifestText === undefined) return { error: "manifest.json must be at the zip root" };
    return { text: manifestText };
  } catch (error) {
    if (error instanceof ZipLimitError) return { error: error.message };
    return { error: "The file is not a valid zip" };
  }
}

export async function uploadAddon(
  type: AddonType,
  zipFilePath: string,
  options: { override: boolean }
): Promise<UploadResult> {
  const read = await readManifestText(zipFilePath);
  if ("error" in read) return reject(read.error);

  const manifest = parseManifest(read.text, type);
  if (typeof manifest === "string") return reject(manifest);

  const { name, version } = manifest;

  if (readDiskAddon(type, name)?.manifest.version === version) {
    return reject(`Version ${version} of ${name} ships with the app`);
  }

  const existing = await findUploadedAddon(type, name, version);
  if (existing && !options.override) {
    return reject(`Version ${version} of ${name} is already uploaded`);
  }
  if (existing?.status === "active") {
    return reject(`Version ${version} of ${name} is active, so it cannot be overridden`);
  }

  const sha = await sha256Of(zipFilePath);
  const downloadLocation = objectKey(type, name, version, sha);

  await putPrivateObject(downloadLocation, zipFilePath);

  // A new key is an object no record names yet. An override with the same key put
  // the same bytes over the object the record names, so that one stays.
  const isNewObject = existing?.downloadLocation !== downloadLocation;

  const stored = { nameLabel: manifest.label, description: manifest.description, sha, downloadLocation };
  let addon: UploadedAddon;
  try {
    addon = existing
      ? await updateUploadedAddon(existing.id, stored)
      : await insertUploadedAddon({ name, type, version, ...stored });
  } catch (error) {
    if (isNewObject) await deletePrivateObject(downloadLocation).catch(() => {});
    throw error;
  }

  if (existing && isNewObject) await deleteOldObject(existing.downloadLocation);
  return { ok: true, addon };
}

// The record already names the new object, so a failed delete leaves an unused
// object, not a broken upload.
async function deleteOldObject(key: string): Promise<void> {
  try {
    await deletePrivateObject(key);
  } catch (error) {
    console.warn(`[nextpress] addons: could not delete the old zip "${key}"`, error);
  }
}
