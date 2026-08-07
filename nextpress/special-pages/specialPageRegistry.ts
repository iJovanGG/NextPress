import { CORE_KEY, type ActivatedAddon, type AddonRegistry } from "NextPress/addons/types";
import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import type { DefaultFiles } from "NextPress/registries/types/defaultFiles";
import { loadSpecialPageDefault, type SpecialPageDefault } from "./loadSpecialPageDefault";

export interface SpecialPageDecl {
  // Plain, no owner prefix: "home", "login", "cart".
  name: string;
  // Shown on the screen, in the pill and in the error text.
  label: string;
  // The fixed URL path. Core only.
  staticRoute?: string;
  // A page of this type always writes noindex and stays out of the sitemap.
  noIndex?: boolean;
  // What the type shows while no published page holds it. Paths of JSON files,
  // relative to the addon folder.
  defaultContent?: DefaultFiles;
}

// The root slug a static route takes: "login" for "/login", "" for "/".
export function staticRouteSlug(staticRoute: string): string {
  return staticRoute.slice(1);
}

interface RegisteredSpecialPage extends SpecialPageDecl {
  owner: string;
  loadedDefault?: SpecialPageDefault;
}

export class SpecialPageRegistry implements AddonRegistry {
  private entries = new AddonKeyedMap<RegisteredSpecialPage>();

  findConflicts(addon: ActivatedAddon): string[] {
    const failures: string[] = [];
    const seen = new Set<string>();

    for (const entry of addon.manifest.specialPages ?? []) {
      if (typeof entry?.name !== "string" || entry.name.trim() === "") {
        failures.push("special page without a name");
        continue;
      }
      const label = `special page "${entry.name}"`;

      if (typeof entry.label !== "string" || entry.label.trim() === "") {
        failures.push(`${label} needs a label`);
      }
      if (entry.staticRoute !== undefined && addon.key !== CORE_KEY) {
        failures.push(`${label}: only core may set staticRoute`);
      }

      if (seen.has(entry.name)) failures.push(`duplicate special page: "${entry.name}"`);
      seen.add(entry.name);

      const owner = this.entries.get(entry.name)?.owner;
      if (owner && owner !== addon.key) failures.push(`${label} is already registered by "${owner}"`);
    }

    return failures;
  }

  // Expects declarations findConflicts accepted.
  register(addon: ActivatedAddon): void {
    for (const entry of addon.manifest.specialPages ?? []) {
      const registered = { ...entry, owner: addon.key, loadedDefault: loadSpecialPageDefault(addon, entry) };
      this.entries.set(addon.key, entry.name, registered);
    }
  }

  unregisterAddon(addonKey: string): void {
    this.entries.deleteAddon(addonKey);
  }

  get(name: string): SpecialPageDecl | undefined {
    return this.entries.get(name);
  }

  // In registration order: core first, then each addon as it activated.
  declared(): SpecialPageDecl[] {
    return this.entries.values();
  }

  // The default that the declaring addon gave, not the theme's.
  registeredDefault(name: string): SpecialPageDefault | undefined {
    return this.entries.get(name)?.loadedDefault;
  }

  isNoIndex(name: string): boolean {
    return this.entries.get(name)?.noIndex === true;
  }

  staticRouteSlugs(): string[] {
    return this.declared().flatMap((declaration) =>
      declaration.staticRoute === undefined ? [] : [staticRouteSlug(declaration.staticRoute)]
    );
  }

  noIndexNames(): string[] {
    return this.declared()
      .filter((declaration) => declaration.noIndex)
      .map((declaration) => declaration.name);
  }
}
