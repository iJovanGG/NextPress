import type { RegisteredTheme } from "NextPress/registries/types/themes";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import { loadDefaultTree } from "NextPress/addons/defaultFiles";
import type { DefaultFiles, DefaultTree } from "NextPress/registries/types/defaultFiles";

// The names that appear more than once, as one message each.
function duplicates(names: string[], describe: (name: string) => string): string[] {
  const repeated = names.filter((name, index) => names.indexOf(name) !== index);
  return [...new Set(repeated)].map(describe);
}

// Each tree is kept under its name, whether or not an addon registers that name.
function loadTrees(
  addon: ActivatedAddon,
  label: string,
  entries: (DefaultFiles & { name: string })[]
): Map<string, DefaultTree> {
  const loaded = new Map<string, DefaultTree>();
  for (const { name, ...files } of entries) {
    const tree = loadDefaultTree(addon, `${name} ${label}`, files);
    if (tree) loaded.set(name, tree);
  }
  return loaded;
}

// The active theme. One value, not a map: only one theme is active at a time.
// Only themes register here: it is in themeRegistries(), not pluginRegistries().
export class ThemeRegistry implements AddonRegistry {
  private current: (RegisteredTheme & { owner: string }) | undefined;
  private layoutDefaults = new Map<string, DefaultTree>();
  private archiveLayoutDefaults = new Map<string, DefaultTree>();
  private specialPageDefaults = new Map<string, DefaultTree>();

  findConflicts(addon: ActivatedAddon): string[] {
    const { layoutDefaults = [], archiveLayoutDefaults = [], specialPageDefaults = [] } = addon.manifest;

    return [
      ...duplicates(
        layoutDefaults.map((entry) => entry.pageType),
        (name) => `layout default for "${name}" is declared twice`
      ),
      ...duplicates(
        archiveLayoutDefaults.map((entry) => entry.taxonomy),
        (name) => `archive layout default for "${name}" is declared twice`
      ),
      ...duplicates(
        specialPageDefaults.map((entry) => entry.specialPage),
        (name) => `special page default for "${name}" is declared twice`
      ),
    ];
  }

  register(addon: ActivatedAddon): void {
    const { manifest } = addon;
    const { layoutDefaults = [], archiveLayoutDefaults = [], specialPageDefaults = [] } = manifest;

    this.layoutDefaults = loadTrees(
      addon,
      "theme layout",
      layoutDefaults.map(({ pageType, ...files }) => ({ name: pageType, ...files }))
    );
    this.archiveLayoutDefaults = loadTrees(
      addon,
      "theme archive layout",
      archiveLayoutDefaults.map(({ taxonomy, ...files }) => ({ name: taxonomy, ...files }))
    );
    this.specialPageDefaults = loadTrees(
      addon,
      "theme special page",
      specialPageDefaults.map(({ specialPage, ...files }) => ({ name: specialPage, ...files }))
    );
    this.current = {
      name: addon.name,
      version: manifest.version,
      label: manifest.label,
      header: manifest.header,
      footer: manifest.footer,
      screenshot: manifest.screenshot,
      owner: addon.key,
    };
  }

  // Only if it is still the active one, so unwinding a failed switch cannot drop
  // the theme that replaced it.
  unregisterAddon(addonKey: string): void {
    if (this.current?.owner !== addonKey) return;
    this.current = undefined;
    this.layoutDefaults = new Map();
    this.archiveLayoutDefaults = new Map();
    this.specialPageDefaults = new Map();
  }

  // The active theme's default layout for a page type, registered or not.
  layoutDefault(pageType: string): DefaultTree | undefined {
    return this.layoutDefaults.get(pageType);
  }

  // The active theme's default archive layout for a taxonomy, or for core under
  // CORE_ARCHIVE, registered or not.
  archiveLayoutDefault(taxonomy: string): DefaultTree | undefined {
    return this.archiveLayoutDefaults.get(taxonomy);
  }

  // The active theme's default content for a special type, registered or not.
  specialPageDefault(name: string): DefaultTree | undefined {
    return this.specialPageDefaults.get(name);
  }

  active(): RegisteredTheme | undefined {
    return this.current;
  }
}
