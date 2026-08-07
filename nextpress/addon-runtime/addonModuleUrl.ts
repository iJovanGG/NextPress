import { statSync } from "node:fs";
import { pathToFileURL } from "node:url";

// The mtime of each addon file, by path. Pinned on globalThis because each module graph gets its own copy of this module.
declare global {
  var __NEXTPRESS_ADDON_FILE_TIMES__: Map<string, number> | undefined;
}

const fileTimes = (globalThis.__NEXTPRESS_ADDON_FILE_TIMES__ ??= new Map<string, number>());

function readFileTime(file: string): number | undefined {
  try {
    return statSync(file).mtimeMs;
  } catch {
    // Unreadable is the importer's problem to report, not this function's.
    return undefined;
  }
}

// In development a recompile changes the files with no addon event, so each call reads the disk.
function cachedFileTime(file: string): number | undefined {
  if (process.env.NODE_ENV !== "production") return readFileTime(file);

  const cached = fileTimes.get(file);
  if (cached !== undefined) return cached;

  const time = readFileTime(file);
  if (time !== undefined) fileTimes.set(file, time);
  return time;
}

// The URL to import a plugin build by. Node keys its module cache on the whole
// URL and never invalidates an entry, so a bare path pins the first build for
// the life of the process: recompiling a plugin would keep serving the old code
// until the server restarted. The mtime query makes a changed file a different
// module, and leaves an unchanged one reusing the cached entry.
export function addonModuleUrl(file: string): string {
  const href = pathToFileURL(file).href;
  const time = cachedFileTime(file);
  return time === undefined ? href : `${href}?v=${time}`;
}

// Makes the next call read each file time from disk again.
export function forgetAddonFileTimes(): void {
  fileTimes.clear();
}
