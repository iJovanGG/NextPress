import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { UploadedAddon } from "NextPress/db/queries/addons";
import {
  MAX_ENTRIES,
  MAX_UNCOMPRESSED_BYTES,
  sha256Of,
  unsafeEntryReason,
} from "NextPress/addons/managers/uploadManager";
import { ZipLimitError, readZip } from "NextPress/addons/zipReader";
import { unpackZip } from "NextPress/addons/zipUnpack";
import { readPrivateObject } from "NextPress/media/storage";

// The file side of an install: the zip of an uploaded version is downloaded,
// checked and unpacked. Nothing here touches the database or the registries.

async function checkEntries(zipPath: string): Promise<void> {
  let entries;
  try {
    ({ entries } = await readZip(zipPath, MAX_ENTRIES));
  } catch (error) {
    if (error instanceof ZipLimitError) throw error;
    throw new Error("The stored file is not a valid zip");
  }

  const unsafe = unsafeEntryReason(entries);
  if (unsafe) throw new Error(unsafe);
}

// Downloads the zip of `uploaded` to the OS temp folder and hands the path to
// `handle`. A wrong sha or an unsafe entry refuses it; the local copy is always deleted.
export async function withVerifiedZip<T>(
  uploaded: UploadedAddon,
  handle: (zipPath: string) => Promise<T>
): Promise<T> {
  const folder = await mkdtemp(path.join(tmpdir(), "nextpress-addon-"));
  const zipPath = path.join(folder, "addon.zip");

  try {
    const stored = await readPrivateObject(uploaded.downloadLocation);
    await pipeline(stored, createWriteStream(zipPath));

    if ((await sha256Of(zipPath)) !== uploaded.sha) {
      throw new Error("The downloaded zip does not match its sha");
    }
    await checkEntries(zipPath);

    return await handle(zipPath);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

// Unpacks into `destDir`, counting the real bytes written.
export function unpackVerified(zipPath: string, destDir: string): Promise<void> {
  return unpackZip(zipPath, destDir, MAX_UNCOMPRESSED_BYTES);
}
