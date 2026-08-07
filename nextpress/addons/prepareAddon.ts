import { addonKey, type ActivatedAddon, type DiskAddon } from "NextPress/addons/types";
import type { AddonManifest } from "NextPress/addons/manifest";
import { resolveManifestPaths } from "NextPress/addons/resolveManifestPaths";
import { qualify } from "NextPress/addons/qualifyTree";
import { inlineIconFiles } from "NextPress/icons/inlineIconFiles";

export interface PreparedAddon {
  addon: ActivatedAddon;
  // Paths that leave the folder or name no file. Any one refuses the activation.
  problems: string[];
}

function qualifyAll(name: string, value: unknown): unknown {
  return Array.isArray(value) ? value.map((entry) => qualify(name, entry)) : qualify(name, value);
}

// The element references an addon may write bare: its elements' children rules.
function qualifyElementIds(name: string, manifest: AddonManifest): AddonManifest {
  return {
    ...manifest,
    ...(manifest.pageElements && {
      pageElements: manifest.pageElements.map((element) =>
        element && typeof element === "object"
          ? {
              ...element,
              ...(element.childrenType !== undefined && {
                childrenType: qualifyAll(name, element.childrenType) as string | string[],
              }),
              ...(element.childrenExclude !== undefined && {
                childrenExclude: qualifyAll(name, element.childrenExclude) as string | string[],
              }),
              ...(element.initialChild !== undefined && {
                initialChild: qualify(name, element.initialChild) as string,
              }),
            }
          : element
      ),
    }),
  };
}

const THEME_KEYS = [
  "header",
  "footer",
  "screenshot",
  "layoutDefaults",
  "archiveLayoutDefaults",
  "specialPageDefaults",
] as const;

// A plugin has no theme part. A theme key it declares is dropped with a
// warning, so nothing resolves, serves or loads it.
function withoutThemeKeys(declared: AddonManifest): AddonManifest {
  const manifest = { ...declared };
  for (const key of THEME_KEYS) {
    if (manifest[key] === undefined) continue;
    console.warn(`[nextpress] plugin "${manifest.name}": "${key}" is for themes only -- dropped`);
    delete manifest[key];
  }
  return manifest;
}

// The addon as every registry receives it: icons inlined, paths full and
// checked, element references full.
export function prepareAddon(disk: DiskAddon): PreparedAddon {
  const name = disk.manifest.name;
  const declared = disk.type === "plugin" ? withoutThemeKeys(disk.manifest) : disk.manifest;
  const resolved = resolveManifestPaths(
    disk.type,
    name,
    disk.dir,
    inlineIconFiles(declared, disk.dir)
  );

  return {
    addon: {
      key: addonKey(disk.type, name),
      name,
      type: disk.type,
      dir: disk.dir,
      manifest: qualifyElementIds(name, resolved.manifest),
      files: resolved.files,
    },
    problems: resolved.problems,
  };
}
