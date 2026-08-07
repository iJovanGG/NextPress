import type { ActivatedAddon, ServerComponentEntry } from "NextPress/addons/types";
import { addonModuleUrl } from "NextPress/addon-runtime/addonModuleUrl";
import { THEME_PART_NAMES } from "NextPress/registries/types/themes";

interface Build {
  clientRenderFile?: string;
  serverRenderFile?: string;
}

// Nothing is imported here: a build imports on its first render, after the host publishes React and
// next/*, so addon code may call them at module load. Expects the paths resolveManifestPaths made full.
export function serverComponentEntries(addon: ActivatedAddon): ServerComponentEntry[] {
  const { manifest } = addon;
  const builds: (Build | undefined)[] = [
    ...(manifest.pageElements ?? []),
    ...(manifest.clientComponents ?? []),
    ...THEME_PART_NAMES.map((part) => manifest[part]),
    ...(manifest.adminMenuPages ?? []),
    ...(manifest.adminMenuSubPages ?? []),
  ];

  const entries: ServerComponentEntry[] = [];
  for (const build of builds) {
    const file = build?.serverRenderFile;
    if (file) entries.push({ key: build.clientRenderFile ?? file, url: addonModuleUrl(file) });
  }
  return entries;
}
