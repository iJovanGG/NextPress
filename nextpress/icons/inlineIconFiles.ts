import { readFileWithin } from "NextPress/addons/managers/diskManager";
import type { AddonManifest } from "NextPress/addons/manifest";

const FILE_PREFIX = "file:";

// "file:<path>" becomes "svg:<file content>", so the registries keep the code
// and no request reads the disk. Throws with the reason for a bad file.
function inlineIconFile(baseDir: string, value: string): string {
  const file = value.slice(FILE_PREFIX.length).trim();
  if (!file.toLowerCase().endsWith(".svg")) {
    throw new Error(`"${file}" is not an .svg file`);
  }
  return `svg:${readFileWithin(baseDir, file)}`;
}

// A bad file is reported and its icon dropped; the entry still registers.
function inlined<T extends object, K extends keyof T>(
  addonName: string,
  baseDir: string,
  entries: T[] | undefined,
  field: K
): T[] | undefined {
  return entries?.map((entry) => {
    const value = entry[field];
    if (typeof value !== "string" || !value.startsWith(FILE_PREFIX)) return entry;

    try {
      return { ...entry, [field]: inlineIconFile(baseDir, value) };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`[nextpress] icon from "${addonName}": ${reason} -- icon dropped`);
      const rest: Partial<T> = { ...entry };
      delete rest[field];
      return rest as T;
    }
  });
}

// baseDir is the addon's folder: the compile has made every "file:" path
// relative to it.
export function inlineIconFiles(manifest: AddonManifest, baseDir: string): AddonManifest {
  const name = manifest.name;
  return {
    ...manifest,
    adminMenuPages: inlined(name, baseDir, manifest.adminMenuPages, "icon"),
    pageElements: inlined(name, baseDir, manifest.pageElements, "icon"),
    pageTypes: inlined(name, baseDir, manifest.pageTypes, "adminMenuIcon"),
    taxonomies: inlined(name, baseDir, manifest.taxonomies, "adminMenuIcon"),
  };
}
