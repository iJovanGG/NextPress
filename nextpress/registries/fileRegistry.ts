import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { ActivatedAddon, AddonFile, AddonRegistry } from "NextPress/addons/types";
import { withoutQuery } from "NextPress/helpers/url";

// The /plugin and /theme allow-list: each browser file of an active addon, by
// URL, to its disk path. A deactivated addon's files stop being served.
export class FileRegistry implements AddonRegistry {
  private byUrl = new AddonKeyedMap<AddonFile>();
  private byDiskPath = new AddonKeyedMap<AddonFile>();

  // The URL carries the addon's type and name, so two owners never share one.
  findConflicts(): string[] {
    return [];
  }

  register(addon: ActivatedAddon): void {
    for (const file of addon.files ?? []) {
      this.byUrl.set(addon.key, file.url, file);
      this.byDiskPath.set(addon.key, file.diskPath, file);
    }
  }

  unregisterAddon(addonKey: string): void {
    this.byUrl.deleteAddon(addonKey);
    this.byDiskPath.deleteAddon(addonKey);
  }

  diskPath(url: string): string | undefined {
    return this.byUrl.get(withoutQuery(url))?.diskPath;
  }

  // The reverse: the file a compiled bundle's sibling is served as, with its
  // stylesheet.
  atDiskPath(diskPath: string): AddonFile | undefined {
    return this.byDiskPath.get(diskPath);
  }
}
